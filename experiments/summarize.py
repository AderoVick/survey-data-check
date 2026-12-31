"""Summarise the simulation study's records into the tables and numbers the paper uses.

    python experiments/summarize.py

Reads results/study_a.csv.gz and results/study_b.csv.gz (run_study.py writes them)
and writes results/summary_a.csv, results/summary_b.csv and results/key_numbers.json.
Every number in the paper, the brief and the site comes from key_numbers.json or the
two summary tables.
"""

from __future__ import annotations

import json
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
RESULTS = ROOT / "results"
CHECKS = ["fast", "straightlining", "missing", "gps"]
RULES = ["old", "new"]
# The cells, in the order experiments/sim/study.js numbers them.
CELLS_A = [(k, m, varied, share) for k in (6, 12, 24) for m in (10, 20, 40, 80)
           for varied in (False, True) for share in (0, 0.1, 0.25, 0.5, 1)]
CELLS_B = [(k, m, tau) for k in (6, 12, 24) for m in (10, 20, 40, 80) for tau in (0, 0.05, 0.1)]
# The condition the text describes first: 12 interviewers with 40 interviews each.
HEAD_K, HEAD_M = 12, 40


def pct(x: float, d: int = 0) -> str:
    """A share as a percentage, rounded half up (12.5 -> 13), after clearing binary noise."""
    q = Decimal(f"{100 * float(x):.9f}").quantize(Decimal(1).scaleb(-d), rounding=ROUND_HALF_UP)
    return f"{q:.{d}f}"


def signed(x: float, d: int = 1) -> str:
    """A difference in percentage points with its sign: +1.4, \u22121.4 or 0.0."""
    text = pct(abs(x), d)
    if float(text) == 0:
        return text
    return ("+" if x > 0 else "\u2212") + text


def paired(d: pd.DataFrame, new: str, old: str) -> tuple[float, float]:
    """Mean and standard error of the per-survey difference in 'any honest interviewer flagged'."""
    x = (d[new] > 0).astype(float) - (d[old] > 0).astype(float)
    return float(x.mean()), float(x.std(ddof=1) / np.sqrt(len(x)))


def num(x: float, d: int = 2) -> str:
    q = Decimal(f"{float(x):.9f}").quantize(Decimal(1).scaleb(-d), rounding=ROUND_HALF_UP)
    text = f"{q:,.{d}f}"
    if float(text.replace(",", "")) == 0:
        text = text.lstrip("-")
    return text.replace("-", "\u2212")


def load_a() -> pd.DataFrame:
    a = pd.read_csv(RESULTS / "study_a.csv.gz")
    cells = pd.DataFrame(CELLS_A, columns=["k", "m", "varied", "share"])
    return a.join(cells, on="cell")


def load_b() -> pd.DataFrame:
    b = pd.read_csv(RESULTS / "study_b.csv.gz")
    cells = pd.DataFrame(CELLS_B, columns=["k", "m", "tau"])
    return b.join(cells, on="cell")


def summary_a(a: pd.DataFrame) -> pd.DataFrame:
    rows = []
    for (k, m, varied, share), d in a.groupby(["k", "m", "varied", "share"], sort=True):
        for rule in RULES:
            row = {"k": k, "m": m, "varied": varied, "share": share, "rule": rule, "surveys": len(d),
                   "honest": int(d.honest.sum()),
                   # per honest interviewer: the share flagged for anything, and for each check
                   "honest_rate": d[f"h_{rule}_any"].sum() / d.honest.sum(),
                   # per survey: the share with at least one honest interviewer flagged
                   "survey_any": (d[f"h_{rule}_any"] > 0).mean()}
            for c in CHECKS:
                row[f"honest_{c}"] = d[f"h_{rule}_{c}"].sum() / d.honest.sum()
            if share > 0:
                row["caught"] = d[f"f_{rule}_any"].mean()
                for c in CHECKS:
                    row[f"caught_{c}"] = d[f"f_{rule}_{c}"].mean()
                row["made"] = int(d.made.iloc[0])
            rows.append(row)
    return pd.DataFrame(rows)


def summary_b(b: pd.DataFrame) -> pd.DataFrame:
    b = b.assign(truth_within=b.rho / (1 - b.tau),
                 deff_old=1 + (b.m - 1) * b.est.clip(lower=0),
                 deff_new=1 + (b.m - 1) * b.adj.clip(lower=0))
    g = b.groupby(["k", "m", "tau", "rho"], sort=True)
    out = g.agg(questions=("est", "size"), old_flag=("old_flag", "mean"), new_flag=("new_flag", "mean"),
                mean_est=("est", "mean"), mean_adj=("adj", "mean"), sd_est=("est", "std"), sd_adj=("adj", "std"),
                truth_within=("truth_within", "first"), mean_deff_old=("deff_old", "mean"),
                mean_deff_new=("deff_new", "mean")).reset_index()
    out["true_deff"] = 1 + (out.m - 1) * out.rho
    return out


def key_numbers(sa: pd.DataFrame, sb: pd.DataFrame, a: pd.DataFrame, b: pd.DataFrame) -> dict:
    v: dict[str, str] = {}
    run = json.loads((RESULTS / "run.json").read_text(encoding="utf-8"))
    v["reps_a"] = f"{run['studies']['A']['reps']:,}"
    v["reps_b"] = f"{run['studies']['B']['reps']:,}"
    v["surveys_a"] = f"{len(a):,}"
    v["surveys_b"] = f"{b.groupby(['cell', 'rep']).ngroups:,}"
    v["surveys_total"] = f"{len(a) + b.groupby(['cell', 'rep']).ngroups:,}"
    v["questions_b"] = f"{len(b):,}"
    v["interviews_total"] = f"{int((a.k * a.m).sum() + b.groupby(['cell', 'rep']).first().eval('k * m').sum()):,}"
    v["cells_a"], v["cells_b"] = str(len(CELLS_A)), str(len(CELLS_B))
    v["head_k"], v["head_m"] = str(HEAD_K), str(HEAD_M)
    v["k_list"], v["m_list"], v["share_list"] = "6, 12 or 24", "10, 20, 40 or 80", "10, 25, 50 or 100"
    v["questions_per_point"] = f"{4 * run['studies']['B']['reps']:,}"

    caught = sa[sa.share > 0].set_index(["k", "m", "varied", "share", "rule"])
    for share in (0.1, 0.25, 0.5, 1):
        tag = pct(share)
        for rule in RULES:
            c = caught.xs((share, rule), level=("share", "rule")).caught
            v[f"caught_{rule}_{tag}_min"], v[f"caught_{rule}_{tag}_max"] = pct(c.min()), pct(c.max())
            h = caught.loc[(HEAD_K, HEAD_M, True, share, rule)]
            v[f"caught_{rule}_{tag}_head"] = pct(h.caught)
            for chk in CHECKS:
                v[f"caught_{rule}_{tag}_{chk}_head"] = pct(h[f"caught_{chk}"])
    for rule in RULES:
        q = caught.xs((0.25, rule), level=("share", "rule")).caught
        for m in (10, 20):
            at = q.xs(m, level="m")
            v[f"caught_{rule}_25_m{m}_min"], v[f"caught_{rule}_25_m{m}_max"] = pct(at.min()), pct(at.max())
    # The published length check looks at the median, so it cannot see a falsifier who fakes under half.
    under_half = caught.xs("old", level="rule")
    under_half = under_half[under_half.index.get_level_values("share") < 0.5]
    v["old_fast_under_half_max"] = pct(under_half.caught_fast.max(), 1)
    v["old_fast_half_max"] = pct(caught.xs((0.5, "old"), level=("share", "rule")).caught_fast.max())

    clean = sa[sa.share == 0].set_index(["k", "m", "varied", "rule"])
    for team, varied in (("equal", False), ("varied", True)):
        for rule in RULES:
            d = clean.xs((varied, rule), level=("varied", "rule"))
            v[f"fa_{rule}_{team}_rate_max"] = pct(d.honest_rate.max(), 1)
            v[f"fa_{rule}_{team}_survey_max"] = pct(d.survey_any.max())
            v[f"fa_{rule}_{team}_survey_min"] = pct(d.survey_any.min())
            worst = d.survey_any.idxmax()
            v[f"fa_{rule}_{team}_survey_max_k"], v[f"fa_{rule}_{team}_survey_max_m"] = str(worst[0]), str(worst[1])
            h = clean.loc[(HEAD_K, HEAD_M, varied, rule)]
            v[f"fa_{rule}_{team}_survey_head"] = pct(h.survey_any)
            v[f"fa_{rule}_{team}_rate_head"] = pct(h.honest_rate, 1)
            # averaged over team sizes, as in Table 5
            for m in (10, 20, 40, 80):
                v[f"fa_{rule}_{team}_m{m}"] = pct(d.xs(m, level="m").survey_any.mean())
    # which check raises the false alarms, over all clean surveys
    a0 = a[a.share == 0]
    for team, varied in (("equal", False), ("varied", True)):
        d = a0[a0.varied == varied]
        for rule in RULES:
            total = sum(d[f"h_{rule}_{c}"].sum() for c in CHECKS)
            for c in CHECKS:
                v[f"fa_{rule}_{team}_share_{c}"] = pct(d[f"h_{rule}_{c}"].sum() / total) if total else "0"
            v[f"fa_{rule}_{team}_flags"] = f"{int(total):,}"

    # Study B
    sb = sb.set_index(["k", "m", "tau", "rho"])
    for tau in (0, 0.05, 0.1):
        tag = pct(tau)
        null = sb.xs((tau, 0.0), level=("tau", "rho"))
        for rule in RULES:
            v[f"null_{rule}_{tag}_max"] = pct(null[f"{rule}_flag"].max(), 1)
            v[f"null_{rule}_{tag}_min"] = pct(null[f"{rule}_flag"].min(), 1)
            v[f"null_{rule}_{tag}_head"] = pct(null.loc[(HEAD_K, HEAD_M), f"{rule}_flag"], 1)
        v[f"est_null_{tag}"] = num(null.mean_est.mean(), 3)
        v[f"adj_null_{tag}"] = num(null.mean_adj.mean(), 3)
        v[f"deff_old_null_{tag}_head"] = num(null.loc[(HEAD_K, HEAD_M), "mean_deff_old"], 2)
        for rho in (0.05, 0.1):
            r = sb.xs((tau, rho), level=("tau", "rho"))
            rtag = pct(rho)
            for rule in RULES:
                v[f"power_{rule}_{tag}_{rtag}_head"] = pct(r.loc[(HEAD_K, HEAD_M), f"{rule}_flag"])
                v[f"power_{rule}_{tag}_{rtag}_max"] = pct(r[f"{rule}_flag"].max())
                v[f"power_{rule}_{tag}_{rtag}_min"] = pct(r[f"{rule}_flag"].min())
    v["null_new_max_all"] = pct(sb.xs(0.0, level="rho").new_flag.max(), 1)
    # bias of the two estimators, pooled over team sizes and workloads
    bias = sb.reset_index().assign(bias_est=lambda d: d.mean_est - d.rho,
                                   bias_adj=lambda d: d.mean_adj - d.truth_within)
    v["bias_adj_max"] = num(bias.bias_adj.abs().max(), 3)
    v["bias_est_0_max"] = num(bias[bias.tau == 0].bias_est.abs().max(), 3)
    worst = bias[bias.tau == 0].set_index(["k", "m", "rho"]).bias_est.abs().idxmax()
    v["bias_est_0_max_k"], v["bias_est_0_max_m"] = str(worst[0]), str(worst[1])
    v["bias_est_0_max_rho"] = f"{worst[2]:.2f}"
    for tau in (0.05, 0.1):
        v[f"bias_est_{pct(tau)}_mean"] = num(bias[bias.tau == tau].bias_est.mean(), 3)

    # the tuning run (tune.py writes tuning.csv)
    tuning = json.loads((RESULTS / "tuning.json").read_text(encoding="utf-8"))
    v["tune_reps"], v["tune_surveys"] = f"{tuning['reps']:,}", f"{tuning['records']:,}"
    t = pd.read_csv(RESULTS / "tuning.csv", keep_default_na=False)
    rows = {"pub": t[t.variant == "published"].iloc[0], "new": t[t.chosen.astype(str) == "True"].iloc[0]}
    rows.update({f"v{i}": t[t.variant == str(i)].iloc[0] for i in range(6)})
    for tag, r in rows.items():
        for col in ("false_alarm_equal", "false_alarm_varied", "caught_quarter", "caught_tenth", "caught_half"):
            v[f"tune_{tag}_{col.replace('false_alarm', 'fa')}"] = pct(float(r[col]))
    v["margin_points"] = pct(float(rows["new"].margin))
    v["ratio_word"] = {2: "twice", 3: "three times"}[int(float(rows["new"].ratio))]
    # how narrowly the chosen variant met the varied-team limit on the tuning surveys
    ta = pd.read_csv(RESULTS / "tuning_a.csv.gz").join(pd.DataFrame(CELLS_A, columns=["k", "m", "varied", "share"]),
                                                       on="cell")
    chosen = rows["new"].variant
    diff, se = paired(ta[(ta.share == 0) & ta.varied], "h_old_any", f"h_v{chosen}")
    v["tune_diff_varied"], v["tune_diff_varied_se"] = pct(diff, 1), pct(se, 1)
    v["tune_diff_varied_z"] = num(diff / se, 2)

    # Monte Carlo error of one cell's rate, at its largest (a rate of one half)
    v["mc_se_a"] = pct(np.sqrt(0.25 / run["studies"]["A"]["reps"]), 1)
    v["mc_se_b"] = pct(np.sqrt(0.25 / (4 * run["studies"]["B"]["reps"])), 1)
    # paired comparisons of the two rules on the same clean varied-team surveys
    cv = a[(a.share == 0) & a.varied]
    head = cv[(cv.k == HEAD_K) & (cv.m == HEAD_M)]
    diff, se = paired(head, "h_new_any", "h_old_any")
    v["fa_varied_head_diff"], v["fa_varied_head_diff_se"] = signed(diff), pct(se, 1)
    diff, se = paired(cv, "h_new_any", "h_old_any")
    v["fa_varied_all_diff"], v["fa_varied_all_diff_se"] = signed(diff), pct(se, 1)
    v["fa_new_varied_all"] = pct((cv.h_new_any > 0).mean())
    v["fa_old_varied_all"] = pct((cv.h_old_any > 0).mean())
    # the straightlining rate of honest respondents, as the engine counts it (equal teams without a falsifier)
    v["honest_straight_rate"] = pct(a[(a.share == 0) & ~a.varied].team_straight.mean(), 1)
    # experiments/check_published.py: the copy of the published rule against the published engine
    check = json.loads((RESULTS / "published_check.json").read_text(encoding="utf-8"))
    for key in ("surveys", "interviewers", "flagged", "mismatch"):
        v[f"pubcheck_{key}"] = f"{check[key]:,}"
    v["engine_mismatch"] = str(int(a.engine_mismatch.sum()))
    tests = RESULTS / "browser_tests.json"
    v["browser_tests"] = str(json.loads(tests.read_text(encoding="utf-8"))["total"]) if tests.exists() else "0"
    return v


def main() -> None:
    a, b = load_a(), load_b()
    sa, sb = summary_a(a), summary_b(b)
    sa.to_csv(RESULTS / "summary_a.csv", index=False, float_format="%.6f", lineterminator="\n")
    sb.to_csv(RESULTS / "summary_b.csv", index=False, float_format="%.6f", lineterminator="\n")
    v = key_numbers(sa, sb, a, b)
    (RESULTS / "key_numbers.json").write_text(json.dumps(v, indent=1, sort_keys=True) + "\n", encoding="utf-8",
                                              newline="\n")
    print(f"{len(v)} key numbers written")


if __name__ == "__main__":
    np.seterr(all="raise")
    main()
