"""Fill the paper's numbers and tables from the study's outputs.

    python experiments/build_paper.py [--draft]

Reads paper/paper.template.md and results/ (summarize.py and tune.py write it), and
writes paper/paper.md, the version people read on GitHub and the one build_site.py
turns into the web page and PDF, and the key-results block of README.md. Every number
comes through a named placeholder, the same ones the website uses, so the paper cannot
drift from the study. Edit the template, not paper.md.
"""

from __future__ import annotations

import json
import re
import sys
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path

import pandas as pd
from scipy.stats import binom

ROOT = Path(__file__).resolve().parents[1]
RESULTS = ROOT / "results"
sys.path.insert(0, str(Path(__file__).resolve().parent))
from summarize import HEAD_K, HEAD_M  # noqa: E402

PAPER_TITLE = ("Catching falsifiers without flagging honest interviewers? A known-truth test of the "
               "interviewer checks in a browser-based survey data checker")
SHORT_TITLE = "Catching falsifiers without flagging honest interviewers?"
DATE_ISO, DATE_TEXT = "2026-12-31", "31 December 2026"
NAME = "survey-data-check"
BASE_URL = f"https://aderovick.github.io/{NAME}/"
REPO_URL = f"https://github.com/AderoVick/{NAME}"
MINUS = "\u2212"


def fill(template: str, values: dict) -> str:
    def sub(m):
        key = m.group(1)
        if key not in values:
            raise KeyError(f"template placeholder {{{{{key}}}}} has no value")
        return str(values[key])

    return re.sub(r"\{\{(\w+)\}\}", sub, template)


def pct(x: float, d: int = 0) -> str:
    """A share as a percentage, rounded half up, after clearing binary noise."""
    q = Decimal(f"{100 * float(x):.9f}").quantize(Decimal(1).scaleb(-d), rounding=ROUND_HALF_UP)
    return f"{q:.{d}f}"


def md_table(header, align, rows) -> str:
    out = ["| " + " | ".join(header) + " |", "|" + "|".join(align) + "|"]
    out += ["| " + " | ".join(r) + " |" for r in rows]
    return "\n".join(out)


def generator() -> dict:
    """The generator's settings, read from the JSON block in experiments/sim/generate.js."""
    text = (ROOT / "experiments" / "sim" / "generate.js").read_text(encoding="utf-8")
    block = re.search(r"// generator:start\s*export const GENERATOR = (\{.*?\});\s*// generator:end", text, re.S)
    if not block:
        raise SystemExit("could not find the GENERATOR block in experiments/sim/generate.js")
    return json.loads(block.group(1))


def engine_rules() -> dict:
    text = (ROOT / "docs" / "assets" / "engine.js").read_text(encoding="utf-8")
    keys = ("quickInterview", "interviewerMinCount", "interviewerMargin", "interviewerRatio", "interviewerAlpha",
            "gpsCluster", "iccFlag", "iccP")
    return {k: float(re.search(rf"\b{k}:\s*([\d.]+)", text).group(1)) for k in keys}


def table_rules(r: dict) -> str:
    gap = f"at least {pct(r['interviewerMargin'])} points above the rest and {r['interviewerRatio']:g} times its rate"
    test = (f"binomial p < {r['interviewerAlpha']:g}/*k* against the rest's rate; "
            f"at least {r['interviewerMinCount']:g} cases")
    rows = [
        ["Length", "median length under half the team's median; at least 5 lengths",
         f"share of quick interviews (under {pct(r['quickInterview'])}% of the median length): {gap}; {test}"],
        ["Straightlining", "at least 3 straightlined, and a rate over 3 times the team's and 10 points above it",
         f"{gap}; {test}"],
        ["Missing answers", "rate 10 points above the team's and over twice it", f"{gap}; {test}"],
        ["Shared GPS points", f"at least 3 points shared with {r['gpsCluster'] - 1:g} or more other interviews, "
                              "and over 20% of the interviewer's points", f"{gap}; {test}"],
    ]
    return md_table(["Check", "Published rule (vs the whole team)", "Revised rule (vs the rest of the team)"],
                    ["---", "---", "---"], rows)


def table_generator(g: dict) -> str:
    sd = g["minutesSdLog"]
    rows = [
        ["Study A: honest interview",
         f"about {g['honestMinutes']} minutes (log-normal, sd {sd} on the log scale); "
         f"{pct(g['straightRate'])}% of respondents set to straightline the {g['items']}-item, "
         f"{g['scale']}-point battery (others may give one answer to every item by chance); "
         f"each answer missing with probability "
         f"{pct(g['missRate'])}%; a GPS point of its own"],
        ["Study A: varied team", f"each honest interviewer's pace varies with sd {g['paceSdLog']} on the log scale, and "
                                 f"their straightlining and missing rates with sd {g['rateSdLog']} (capped at "
                                 f"{pct(g['rateCap'])}%)"],
        ["Study A: made-up interview", f"about {g['madeMinutes']} minutes (sd {sd} on the log scale); straightlined "
                                       f"with probability {pct(g['madeStraight'])}%; recorded at one of "
                                       f"{g['fakeSpots']} fixed GPS points with probability "
                                       f"{pct(g['madeSharedGps'])}%; answers missing at 1/{g['madeMissDivisor']} "
                                       "of the interviewer's usual rate"],
        ["Study A: other columns", "ID, interviewer, region, start and end times, latitude, longitude, age, "
                                   "household size and the battery"],
        ["Study B: questions", f"{g['questions']} continuous questions; true interviewer ICC "
                               + ", ".join(f"{x:g}" for x in g["iccLevels"])
                               + f" ({g['questions'] // len(g['iccLevels'])} questions each)"],
        ["Both: areas", f"{g['perRegion']} interviewers per region; households spread around the region's centre "
                        f"(sd {g['gpsSdDegrees']} degrees)"],
    ]
    return md_table(["Part", "Setting"], ["---", "---"], rows)


def table_tuning(t: pd.DataFrame) -> str:
    rows = []
    for _, r in t.iterrows():
        if r.variant == "published":
            label = "Published rule"
        else:
            label = f"{pct(float(r.margin))} points, {int(float(r.ratio))} times"
            if str(r.chosen) == "True":
                label = f"**{label} (chosen)**"
        rows.append([label, pct(r.false_alarm_equal), pct(r.false_alarm_varied), pct(r.caught_tenth),
                     pct(r.caught_quarter), pct(r.caught_half)])
    return md_table(["Variant (margin, ratio)", "False alarms, equal teams", "False alarms, varied teams",
                     "Catches, a tenth made up", "Catches, a quarter", "Catches, a half"],
                    ["---", "---:", "---:", "---:", "---:", "---:"], rows)


def table_caught(sa: pd.DataFrame) -> str:
    d = sa[(sa.k == HEAD_K) & (sa.share > 0)].set_index(["varied", "share", "m", "rule"]).caught
    rows = []
    for varied, team in ((False, "Equal"), (True, "Varied")):
        for share in (0.1, 0.25, 0.5, 1):
            cells = [f"{pct(d[(varied, share, m, 'old')])} / {pct(d[(varied, share, m, 'new')])}"
                     for m in (10, 20, 40, 80)]
            rows.append([team, f"{pct(share)}%"] + cells)
    return md_table(["Team", "Made up", "10 interviews each", "20", "40", "80"],
                    ["---", "---:", "---:", "---:", "---:", "---:"], rows)


def table_false(sa: pd.DataFrame) -> str:
    d = sa[sa.share == 0].groupby(["varied", "m", "rule"])[["honest_rate", "survey_any"]].mean()
    rows = []
    for varied, team in ((False, "Equal"), (True, "Varied")):
        for m in (10, 20, 40, 80):
            o, n = d.loc[(varied, m, "old")], d.loc[(varied, m, "new")]
            rows.append([team, str(m), f"{pct(o.honest_rate, 1)} / {pct(n.honest_rate, 1)}",
                         f"{pct(o.survey_any)} / {pct(n.survey_any)}"])
    return md_table(["Team", "Interviews each", "Honest interviewers flagged", "Surveys with one or more flagged"],
                    ["---", "---:", "---:", "---:"], rows)


def table_icc(sb: pd.DataFrame) -> str:
    d = sb[(sb.k == HEAD_K) & (sb.m == HEAD_M)].set_index(["tau", "rho"])
    rows = []
    for rho in (0, 0.01, 0.02, 0.05, 0.1):
        rows.append([f"{rho:g}"] + [f"{pct(d.loc[(tau, rho), 'old_flag'])} / {pct(d.loc[(tau, rho), 'new_flag'])}"
                                    for tau in (0, 0.05, 0.1)])
    return md_table(["True interviewer ICC", "No regional differences", "Regions hold 5%", "Regions hold 10%"],
                    ["---:", "---:", "---:", "---:"], rows)


def site_values() -> dict:
    meta = json.loads((ROOT / "project.json").read_text(encoding="utf-8"))
    doi = meta.get("paperDoi", "")
    return {
        "paper_title": PAPER_TITLE, "short_title": SHORT_TITLE, "date_iso": DATE_ISO, "date_text": DATE_TEXT,
        "date_slash": DATE_ISO.replace("-", "/"), "base_url": BASE_URL, "repo_url": REPO_URL, "paper_doi": doi,
        "doi_line": f"DOI [{doi}](https://doi.org/{doi}) · " if doi else "",
    }


def paper_values() -> dict:
    v = json.loads((RESULTS / "key_numbers.json").read_text(encoding="utf-8"))
    sa = pd.read_csv(RESULTS / "summary_a.csv")
    sb = pd.read_csv(RESULTS / "summary_b.csv")
    t = pd.read_csv(RESULTS / "tuning.csv", keep_default_na=False)
    v.update(site_values())
    v.update(table_rules_md=table_rules(engine_rules()), table_generator_md=table_generator(generator()),
             table_tuning_md=table_tuning(t), table_caught_md=table_caught(sa), table_false_md=table_false(sa),
             table_icc_md=table_icc(sb))
    checks(v, sa, sb, t)
    return v


def checks(v: dict, sa: pd.DataFrame, sb: pd.DataFrame, t: pd.DataFrame) -> None:
    """Stop the build if a sentence in the paper no longer matches the results."""
    f = float
    if engine_rules()["interviewerMargin"] != f(t[t.chosen.astype(str) == "True"].iloc[0].margin):
        raise SystemExit("the engine's margin is not the tuned one; run tune.py")
    caught = sa[sa.share > 0]
    new25, old25 = caught[(caught.share == 0.25) & (caught.rule == "new")], caught[(caught.share == 0.25) & (caught.rule == "old")]
    if not (new25.caught.min() > old25.caught.max() - 0.2 and new25.caught.mean() > old25.caught.mean() + 0.3):
        raise SystemExit("the revised rule no longer catches a quarter-time falsifier much more often; revise 5.1")
    if f(v["old_fast_under_half_max"]) > 5:
        raise SystemExit("the published length check now catches falsifiers below half; revise 5.1")
    if new25.loc[new25.caught.idxmin(), "m"] != 10:
        raise SystemExit("the lowest catches of the revised rule are no longer at a workload of ten; revise 5.1")
    head = new25[(new25.k == HEAD_K) & (new25.m == HEAD_M) & new25.varied].iloc[0]
    if not head.caught_fast >= max(head.caught_straightlining, head.caught_gps):
        raise SystemExit("the quick-interview check is no longer the main source of catches; revise 5.1")
    if f(v["caught_new_10_max"]) >= 50:
        raise SystemExit("a tenth-time falsifier is no longer usually missed; revise 5.1 and the brief")
    if not f(v["caught_new_25_m20_min"]) > f(v["caught_new_25_m10_max"]):
        raise SystemExit("20 interviews no longer beat 10 for catching a quarter-time falsifier; revise 6.2 and the brief")
    if not (v["caught_old_100_min"] == v["caught_new_100_min"] == "100" and caught[caught.share == 1].caught.min() == 1):
        raise SystemExit("a full-time falsifier is no longer caught in every survey; revise 5.1 and Figure 1")
    if v["pubcheck_mismatch"] != "0" or v["engine_mismatch"] != "0":
        raise SystemExit("a copy of a rule no longer matches the engine; revise 4.2")
    q25 = new25.groupby("m").caught.min()
    if not (q25[20] <= q25[40] and q25[20] <= q25[80]):
        raise SystemExit("20 interviews is no longer the weakest workload from 20 on; revise 6.2")
    clean = sa[sa.share == 0]
    eq = clean[~clean.varied]
    if not (eq[eq.rule == "new"].survey_any.max() < eq[eq.rule == "old"].survey_any.max() / 2):
        raise SystemExit("the revised rule no longer cuts false alarms in equal teams; revise 5.2")
    if v["fa_old_equal_survey_max_k"] != "24":
        raise SystemExit("the published rule's worst false alarms are no longer in the largest teams; revise 5.2")
    eq_old = clean[~clean.varied & (clean.rule == "old")]
    if eq_old[["honest_fast", "honest_missing", "honest_gps"]].to_numpy().sum() != 0:
        raise SystemExit("straightlining is no longer the only source of the published rule's false alarms in equal teams; revise 5.2")
    va = clean[clean.varied].groupby(["m", "rule"]).survey_any.mean()
    if not (all(va[(m, "new")] < va[(m, "old")] for m in (10, 20)) and all(va[(m, "new")] > va[(m, "old")] for m in (40, 80))):
        raise SystemExit("the revised rule no longer flags fewer honest interviewers at 10-20 and more at 40-80 in varied teams; revise 5.2")
    va80 = clean[clean.varied & (clean.m == 80)].pivot_table(index="k", columns="rule", values="survey_any")
    vk = clean[clean.varied].pivot_table(index=["k", "m"], columns="rule", values="survey_any")
    if not ((vk.loc[6].new > vk.loc[6].old).all() and (vk.loc[24].new < vk.loc[24].old).loc[[10, 20, 40]].all()):
        raise SystemExit("the varied-team pattern by team size changed; revise 5.2 and the abstract")
    if not (va80.new > va80.old).all():
        raise SystemExit("at 80 interviews each the revised rule is no longer above the published one for every team size; revise Figure 2")
    if not f(v["fa_new_varied_share_fast"]) > f(v["fa_new_varied_share_straightlining"]):
        raise SystemExit("quick interviews are no longer the main false alarm in varied teams; revise 5.2")
    nb = sb.set_index(["k", "m", "tau", "rho"])
    null_max = sb[sb.rho == 0].new_flag.max()
    cells = len(sb[sb.rho == 0])
    per = int(v["questions_per_point"].replace(",", ""))
    # chance that the highest of the null conditions reaches this rate when each is Binomial(per, 0.01)
    p_max = 1 - binom.cdf(round(null_max * per) - 1, per, 0.01) ** cells if cells else 1
    if cells != 36 or p_max < 0.05:
        raise SystemExit("the within-area check's null flags are higher than chance at 1%; revise 5.3")
    if not (f(v["null_old_10_head"]) > 40 and f(v["null_old_5_head"]) > 15):
        raise SystemExit("the published check's regional false flags changed; revise 5.3")
    if not nb.loc[(HEAD_K, HEAD_M, 0, 0.1), "new_flag"] < nb.loc[(HEAD_K, HEAD_M, 0, 0.1), "old_flag"]:
        raise SystemExit("the within-area check is no longer less powerful without regional differences; revise 5.3")
    if not (f(v["power_new_0_5_max"]) <= 55):
        raise SystemExit("a true ICC of 0.05 is now flagged well over half the time without regions; revise 5.3")
    if not abs(f(v["tune_diff_varied_z"].replace("\u2212", "-"))) < 2:
        raise SystemExit("the chosen variant no longer meets the varied-team limit narrowly; revise 4.4")
    if not (f(v["bias_est_0_max"]) < 0.02 and f(v["bias_adj_max"]) < 0.015 and f(v["bias_est_10_mean"]) > 0.05):
        raise SystemExit("the estimates' biases changed; revise 5.4")
    b0 = sb[sb.tau == 0].assign(b=lambda d: d.mean_est - d.rho)
    six = b0[(b0.k == 6) & (b0.rho == 0.1)]
    if not (b0.loc[b0.b.abs().idxmax(), "b"] < 0 and v["bias_est_0_max_k"] == "6" and v["bias_est_0_max_rho"] == "0.10"
            and len(six) == 4 and (six.b < 0).all()):
        raise SystemExit("the published estimate's largest gaps are no longer underestimates with six interviewers; revise 5.4")
    tun = t.set_index("variant")
    limits = ["false_alarm_equal", "false_alarm_varied"]
    measures = limits + ["caught_tenth", "caught_quarter", "caught_half"]
    scores = tun[measures].astype(float)
    # Section 4.4 discusses both ratios at each margin, and the tie is on Table 3 measures.
    if not ((scores.loc[["0", "1"], "false_alarm_varied"] > scores.loc["published", "false_alarm_varied"]).all()
            and scores.loc[["2", "3", "4", "5"], limits].le(scores.loc["published", limits]).all().all()
            and scores.loc["2"].equals(scores.loc["3"])
            and (scores.loc[["4", "5"], "caught_quarter"] < scores.loc["2", "caught_quarter"]).all()):
        raise SystemExit("the tuning results no longer match 4.4; revise the text")


README_RESULTS = """A known-truth simulation ran this tool's own engine on {{surveys_total}} synthetic surveys, in teams of {{k_list}} interviewers with {{m_list}} interviews each, and on {{tune_surveys}} more to tune the revised rule. In some surveys one interviewer made up part of their interviews; in others each question had a known interviewer effect and regions could differ.

| | Published rule | Revised rule |
|---|---:|---:|
| Falsifier who made up a quarter of their interviews flagged (team of {{head_k}}, {{head_m}} interviews each, varied team) | {{caught_old_25_head}}% | {{caught_new_25_head}}% |
| … range over all team sizes, workloads and team types | {{caught_old_25_min}}–{{caught_old_25_max}}% | {{caught_new_25_min}}–{{caught_new_25_max}}% |
| Surveys with an honest interviewer flagged, equal teams (worst cell) | {{fa_old_equal_survey_max}}% | {{fa_new_equal_survey_max}}% |
| Surveys with an honest interviewer flagged, varied teams (worst cell) | {{fa_old_varied_survey_max}}% | {{fa_new_varied_survey_max}}% |
| Questions with no interviewer effect flagged when regions hold 10% of the variance (team of {{head_k}}, {{head_m}} each) | {{null_old_10_head}}% | {{null_new_10_head}}% |

* **The old length check rarely caught partial fabrication.** It could flag an interviewer only if at least half their interviews lasted less than half the team's median time. It flagged at most {{old_fast_under_half_max}}% of those who made up fewer than half their interviews.
* **Fixed cut-offs flagged honest interviewers by chance in large teams.** With 24 interviewers, someone often crossed the published straightlining cut-off by luck. The revised rule's binomial test, corrected for the size of the team, removed most of these flags.
* **Regional differences looked like interviewer effects.** With a tenth of the variance between regions, the published check flagged {{null_old_10_head}}% of questions that had no interviewer effect at all. Comparing interviewers within areas brought this down to {{null_new_10_head}}%.
* **The trade-off.** In teams where honest interviewers really differ, the revised rule flags more of them than the published rule in small teams and at large workloads ({{fa_new_varied_m80}}% of surveys against {{fa_old_varied_m80}}% at 80 interviews each, averaged over team sizes), mostly for quick interviews. A flag is a reason for a back-check, not a finding.

The tool now uses the revised rules. All data are synthetic."""


def fill_readme(values: dict) -> None:
    path = ROOT / "README.md"
    text = path.read_text(encoding="utf-8")
    pattern = re.compile(r"(<!-- key-results:start -->).*?(<!-- key-results:end -->)", re.S)
    if not pattern.search(text):
        raise SystemExit("README.md is missing the key-results markers")
    body = fill(README_RESULTS, values)
    text = pattern.sub(lambda m: m.group(1) + "\n" + body + "\n" + m.group(2), text, count=1)
    path.write_text(text, encoding="utf-8", newline="\n")


def main() -> None:
    src = (ROOT / "paper" / "paper.template.md").read_text(encoding="utf-8")
    values = paper_values()
    fill_readme(values)
    out = fill(src, values)
    left = re.findall(r"\{\{\w+\}\}|\[\[CHECK[^\]]*\]\]", out)
    if left and "--draft" not in sys.argv:
        raise SystemExit(f"unfilled placeholders or unchecked claims: {sorted(set(left))}")
    banner = ("<!-- Generated by experiments/build_paper.py from paper/paper.template.md and results/. "
              "Edit the template, not this file. -->\n")
    out = re.sub(r"\A(---\n.*?\n---\n)", lambda m: m.group(1) + banner, out, flags=re.S)
    (ROOT / "paper" / "paper.md").write_text(out, encoding="utf-8", newline="\n")
    body = re.sub(r"\A---\n.*?\n---\n", "", out, flags=re.S)
    body = body.split("## References")[0]
    print("paper/paper.md written,", len(out.split()), "words in all,", len(body.split()), "before the references")


if __name__ == "__main__":
    main()
