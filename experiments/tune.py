"""Choose the revised interviewer rule's thresholds from the tuning run.

    python experiments/tune.py

The tuning run (run_study.py --tune) scores six variants of the revised rule on
surveys drawn from seeds the main study never uses. Each variant asks a rate to
be some margin above the rest of the team (10, 15 or 20 points) and some ratio
of it (2 or 3 times); the binomial test and the minimum of three cases are the
same in all of them. The rule for choosing, fixed before the tuning run:

    Among the variants that, in surveys with no falsifier, flag at least one honest
    interviewer in no larger a share of surveys than the published rule does (for
    teams of equal interviewers and for varied teams separately, each averaged over
    the 12 team sizes and workloads), choose the one that most often catches a
    falsifier who makes up a quarter of their interviews (averaged over all 24 cells).
    If none qualifies, choose the one with the fewest false alarms in varied teams.
    Ties go to fewer false alarms in varied teams, then to the smaller ratio.

Writes results/tuning.csv and prints the choice. Stops if the engine's RULES do
not hold the chosen thresholds.
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
from summarize import CELLS_A, RESULTS, ROOT  # noqa: E402

VARIANTS = [(margin, ratio) for margin in (0.1, 0.15, 0.2) for ratio in (2, 3)]  # as in experiments/sim/study.js


def engine_rule() -> tuple[float, float]:
    text = (ROOT / "docs" / "assets" / "engine.js").read_text(encoding="utf-8")
    margin = float(re.search(r"interviewerMargin:\s*([\d.]+)", text).group(1))
    ratio = float(re.search(r"interviewerRatio:\s*([\d.]+)", text).group(1))
    return margin, ratio


def score(path: Path = RESULTS / "tuning_a.csv.gz") -> pd.DataFrame:
    a = pd.read_csv(path).join(pd.DataFrame(CELLS_A, columns=["k", "m", "varied", "share"]), on="cell")
    clean = a[a.share == 0]
    quarter = a[a.share == 0.25]
    rows = []
    columns = [("published", "h_old_any", "f_old_any")] + [(i, f"h_v{i}", f"f_v{i}") for i in range(len(VARIANTS))]
    for label, h, f in columns:
        fa = clean.assign(any=clean[h] > 0).groupby(["varied", "k", "m"])["any"].mean().groupby("varied").mean()
        rows.append({
            "variant": label,
            "margin": "" if label == "published" else VARIANTS[label][0],
            "ratio": "" if label == "published" else VARIANTS[label][1],
            "false_alarm_equal": fa[False],
            "false_alarm_varied": fa[True],
            "caught_quarter": quarter.groupby(["k", "m", "varied"])[f].mean().mean(),
            "caught_tenth": a[a.share == 0.1].groupby(["k", "m", "varied"])[f].mean().mean(),
            "caught_half": a[a.share == 0.5].groupby(["k", "m", "varied"])[f].mean().mean(),
        })
    return pd.DataFrame(rows)


def choose(t: pd.DataFrame) -> pd.Series:
    pub = t[t.variant == "published"].iloc[0]
    cand = t[t.variant != "published"]
    ok = cand[(cand.false_alarm_equal <= pub.false_alarm_equal) & (cand.false_alarm_varied <= pub.false_alarm_varied)]
    if len(ok):
        return ok.sort_values(["caught_quarter", "false_alarm_varied", "ratio"], ascending=[False, True, True],
                              kind="stable").iloc[0]
    return cand.sort_values(["false_alarm_varied", "ratio"], kind="stable").iloc[0]


def main() -> None:
    t = score()
    best = choose(t)
    t["chosen"] = t.variant == best.variant
    t.to_csv(RESULTS / "tuning.csv", index=False, float_format="%.6f", lineterminator="\n")
    print(t.to_string(index=False))
    print(f"chosen: margin {best.margin}, ratio {best.ratio}")
    if engine_rule() != (float(best.margin), float(best.ratio)):
        raise SystemExit(f"docs/assets/engine.js has margin and ratio {engine_rule()}; set them to the chosen variant")


if __name__ == "__main__":
    main()
