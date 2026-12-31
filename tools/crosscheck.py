"""Independent reference implementation of Survey Data Check's rules.

Written separately from the browser engine with pandas, numpy and scipy. It
reads the sample CSV, recomputes every count and statistic the engine
reports, and writes docs/tests/reference.js. The browser tests then require
the engine to match these numbers (counts exactly, statistics to 1e-9).

Run from the repository root:  python tools/crosscheck.py
"""
from __future__ import annotations

import json
import math
import re
from pathlib import Path

import numpy as np
import pandas as pd
from scipy import stats

ROOT = Path(__file__).resolve().parents[1]
SAMPLE = ROOT / "docs" / "sample" / "household-survey-sample.csv"
OUT = ROOT / "docs" / "tests" / "reference.js"

MISSING = {"", "na", "n/a", "nan", "null", "none", ".", "-", "#n/a"}
CODES = {-9, -99, -999, -9999, -8, -88, -888, -98, -97, -77, -777, 77, 88, 97, 98, 99, 777, 888, 999, 9999, 99999}
NUMBER = r"[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?"
DATETIME = r"\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)?\s*(?:Z|[+-]\d{2}:?\d{2})?"
# The sample's column roles. The browser tests check that the engine detects these.
ROLES = {"id": "submission_id", "enumerator": "enumerator", "start": "start_time", "end": "end_time",
         "weight": "weight", "lat": "latitude", "lon": "longitude"}
# The area column groups the interviewer effects but stays an ordinary answer column for every other check.
AREA = "region"


def octile_skewness(values) -> float:
    """((Q7/8 - Q1/2) - (Q1/2 - Q1/8)) / (Q7/8 - Q1/8) with numpy's default (linear) quantiles."""
    lo, mid, hi = np.quantile(np.asarray(values, dtype=float), [0.125, 0.5, 0.875])
    return float((hi + lo - 2 * mid) / (hi - lo)) if hi > lo else 0.0


def column_type(present: pd.Series, numbers: pd.Series) -> str:
    if present.empty:
        return "empty"
    if numbers.notna().sum() >= 0.95 * len(present):
        return "numeric"
    rest = present[numbers.isna()]
    if rest.str.fullmatch(DATETIME).sum() >= 0.95 * len(present):
        return "datetime"
    levels = present.nunique()
    if levels <= 30 or levels <= 0.05 * len(present):
        return "categorical"
    return "text"


def finite_or_none(x):
    x = float(x)
    return None if math.isnan(x) else x


def main() -> None:
    raw = pd.read_csv(SAMPLE, dtype=str, keep_default_na=False)
    n = len(raw)
    columns = list(raw.columns)
    trimmed = raw.apply(lambda s: s.str.strip())
    missing = trimmed.apply(lambda s: s.str.lower().isin(MISSING))
    numbers = {c: pd.to_numeric(trimmed[c].where(trimmed[c].str.fullmatch(NUMBER) & ~missing[c]), errors="coerce") for c in columns}
    types = {c: column_type(trimmed[c][~missing[c]], numbers[c][~missing[c]]) for c in columns}
    role_cols = set(ROLES.values())
    non_role = [c for c in columns if c not in role_cols]
    analysis = [c for c in non_role if types[c] == "numeric"]
    ref: dict = {"rows": n, "cols": len(columns), "types": types}

    empty = missing.all(axis=1)
    exact = raw[~empty].duplicated(keep="first").reindex(raw.index, fill_value=False)
    ref["exactDuplicates"] = int(exact.sum())
    live = ~empty & ~exact
    ids = trimmed.loc[live & ~missing["submission_id"], "submission_id"]
    counts = ids.value_counts()
    ref["reusedIds"] = int((counts > 1).sum())
    ref["reusedRows"] = int(counts[counts > 1].sum())
    ref["missingIds"] = int((live & missing["submission_id"]).sum())
    ref["sameAnswers"] = int(raw.loc[live, [c for c in columns if c != "submission_id"]].duplicated(keep="first").sum())

    clean = {}
    ref["codes"] = {}
    for c in analysis:
        x = numbers[c]
        values = x.dropna()
        is_code = values.isin(CODES)
        rest = values[~is_code]
        found = values[is_code].value_counts()
        flagged = {}
        if len(found) and len(rest) >= 10:
            q1, q3 = np.percentile(rest, [25, 75])
            lo, hi = q1 - 3 * (q3 - q1), q3 + 3 * (q3 - q1)
            for code, k in found.items():
                if k >= 2 and (code < lo or code > hi or (code < 0 and rest.min() >= 0)):
                    flagged[str(int(code))] = int(k)
        if flagged:
            ref["codes"][c] = dict(sorted(flagged.items(), key=lambda kv: int(kv[0])))
        clean[c] = x.mask(x.isin([int(k) for k in flagged]))

    ref["textInNumeric"] = {}
    for c in columns:
        if types[c] == "numeric":
            bad = int((~missing[c] & numbers[c].isna()).sum())
            if bad:
                ref["textInNumeric"][c] = bad

    ref["spelling"] = {}
    for c in columns:
        if types[c] != "categorical":
            continue
        values = raw.loc[~missing[c], c]
        keys = values.str.strip().str.lower().str.replace(r"\s+", " ", regex=True)
        changed = 0
        for _, group in values.groupby(keys, sort=False):
            tally = group.value_counts(sort=False)
            if len(tally) < 2:
                continue
            first_seen = {v: group.index[group == v][0] for v in tally.index}
            canonical = sorted(tally.index, key=lambda v: (-tally[v], first_seen[v]))[0]
            changed += int(tally.sum() - tally[canonical])
        if changed:
            ref["spelling"][c] = changed

    start = pd.to_datetime(trimmed["start_time"], format="%Y-%m-%dT%H:%M:%S")
    end = pd.to_datetime(trimmed["end_time"], format="%Y-%m-%dT%H:%M:%S")
    minutes = (end - start).dt.total_seconds() / 60
    positive = minutes[minutes > 0]
    med = float(positive.median())
    long_cut = max(3 * med, 120)
    short = (minutes > 0) & (minutes < med / 3)
    long = (minutes > 0) & ~short & (minutes > long_cut)
    q1, q3 = np.percentile(positive, [25, 75])
    ref["duration"] = {"median": med, "q1": float(q1), "q3": float(q3), "n": int(len(positive)),
                       "negative": int((minutes <= 0).sum()), "short": int(short.sum()), "long": int(long.sum())}

    prefixes: dict[str, list[str]] = {}
    for c in analysis:
        m = re.fullmatch(r"(.*\D)(\d+)", c)
        values = clean[c].dropna()
        if not m or values.empty or not (values == values.round()).all() or values.nunique() > 11:
            continue
        prefixes.setdefault(m.group(1), []).append(c)
    batteries = {}
    for prefix, items in prefixes.items():
        block = pd.concat([clean[c] for c in items], axis=1)
        if len(items) >= 5 and block.max().max() - block.min().min() <= 10:
            batteries[prefix] = items
    eligible = pd.Series(False, index=raw.index)
    straight = pd.Series(False, index=raw.index)
    ref["batteries"] = {}
    for prefix, items in batteries.items():
        block = pd.concat([clean[c] for c in items], axis=1)
        complete = block.notna().all(axis=1)
        same = complete & (block.nunique(axis=1) == 1)
        eligible |= complete
        straight |= same
        ref["batteries"][prefix] = {"items": len(items), "complete": int(complete.sum()), "straight": int(same.sum())}

    lat, lon = numbers["latitude"], numbers["longitude"]
    both = lat.notna() & lon.notna()
    invalid = both & ((lat.abs() > 90) | (lon.abs() > 180))
    zero = both & ~invalid & (lat == 0) & (lon == 0)
    valid = both & ~invalid & ~zero
    point_size = pd.Series(0, index=raw.index)
    point_size[valid] = pd.DataFrame({"lat": lat[valid], "lon": lon[valid]}).groupby(["lat", "lon"])["lat"].transform("size")
    clustered = valid & (point_size >= 3)
    n_clusters = int(pd.DataFrame({"lat": lat[clustered], "lon": lon[clustered]}).drop_duplicates().shape[0])
    ref["gps"] = {"invalid": int(invalid.sum()), "zero": int(zero.sum()), "clustered": int(clustered.sum()), "clusters": n_clusters}

    row_missing = missing[non_role].sum(axis=1)
    quick = (minutes > 0) & (minutes < 0.5 * med)

    def summarise(index: pd.Index) -> dict:
        d = minutes[index]
        d = d[d > 0]
        return {
            "n": int(len(index)),
            "medianMinutes": float(d.median()) if len(d) else float("nan"),
            "quick": int(quick[index].sum()), "durations": int(len(d)),
            "straight": int(straight[index].sum()), "eligible": int(eligible[index].sum()),
            "missingCells": int(row_missing[index].sum()), "cells": int(len(index) * len(non_role)),
            "sharedGps": int(clustered[index].sum()), "gpsPoints": int(valid[index].sum()),
        }

    def ratio(a, b):
        return a / b if b else float("nan")

    # Each interviewer against the rest of the team: at least 3 cases, 15 points above the rest and twice
    # as high, and a one-sided binomial test against the rest's rate with p < 0.05 / (number of interviewers).
    checks = {"fast": ("quick", "durations"), "straightlining": ("straight", "eligible"),
              "missing": ("missingCells", "cells"), "gps": ("sharedGps", "gpsPoints")}
    group_key = trimmed.loc[~missing["enumerator"], "enumerator"]
    people = {name: summarise(pd.Index(index)) for name, index in group_key.groupby(group_key).groups.items()}
    totals = {c: (sum(s[x] for s in people.values()), sum(s[n] for s in people.values()),
                  sum(1 for s in people.values() if s[n] > 0)) for c, (x, n) in checks.items()}
    ref["interviewers"] = {}
    for name, s in people.items():
        flags, pvalues = [], {}
        for check, (xk, nk) in checks.items():
            x, n = s[xk], s[nk]
            tx, tn, k = totals[check]
            if not n or not tn - n:
                continue
            rate, rest = x / n, (tx - x) / (tn - n)
            pvalue = float(stats.binom.sf(x - 1, n, rest)) if rest > 0 else float(x <= 0)
            pvalues[check] = pvalue
            if x >= 3 and rate >= rest + 0.15 and rate >= 2 * rest and pvalue < 0.05 / k:
                flags.append(check)
        ref["interviewers"][name] = {
            "n": s["n"], "medianMinutes": finite_or_none(s["medianMinutes"]),
            "quickRate": finite_or_none(ratio(s["quick"], s["durations"])),
            "straightRate": finite_or_none(ratio(s["straight"], s["eligible"])),
            "missingRate": finite_or_none(ratio(s["missingCells"], s["cells"])),
            "sharedGpsRate": finite_or_none(ratio(s["sharedGps"], s["gpsPoints"])),
            "flags": flags, "p": pvalues,
        }

    def one_way(frame: pd.DataFrame, by: list[str], within: list[str] | None = None):
        """ANOVA intraclass correlation: groups `by`, compared within `within` (nested) if given."""
        sizes = frame.groupby(by)["y"].size()
        means = frame.groupby(by)["y"].transform("mean")
        ssw = float(((frame["y"] - means) ** 2).sum())
        if within:
            area_mean = frame.groupby(within)["y"].transform("mean")
            ssb = float(((means - area_mean) ** 2).sum())
            area_n = frame.groupby(within)["y"].size()
            per_area = sizes.groupby(level=within).apply(lambda s: float((s ** 2).sum()))
            sum_sq = float((per_area / area_n).sum())
            d1 = len(sizes) - len(area_n)
        else:
            ssb = float(((means - frame["y"].mean()) ** 2).sum())
            sum_sq = float((sizes ** 2).sum()) / len(frame)
            d1 = len(sizes) - 1
        n_total = len(frame)
        d2 = n_total - len(sizes)
        if d1 < 1 or d2 < 1:
            return None
        msb, msw = ssb / d1, ssw / d2
        if not msw > 0:
            return None
        n0 = (n_total - sum_sq) / d1
        f = msb / msw
        return {"rho": (msb - msw) / (msb + (n0 - 1) * msw), "F": f, "p": float(stats.f.sf(f, d1, d2)), "d1": d1, "d2": d2}

    ref["icc"] = {}
    area = trimmed[AREA].str.lower().str.replace(r"\s+", " ", regex=True)
    for c in analysis:
        frame = pd.DataFrame({"g": trimmed["enumerator"], "a": area, "y": clean[c]})[~missing["enumerator"] & clean[c].notna()]
        plain = one_way(frame, ["g"])
        if plain is None:
            continue
        entry = {"rho": plain["rho"], "F": plain["F"], "p": plain["p"], "k": int(frame["g"].nunique()), "N": int(len(frame))}
        nested = one_way(frame[~missing.loc[frame.index, AREA]], ["a", "g"], within=["a"])
        if nested is not None:
            entry["adjusted"] = nested
        ref["icc"][c] = entry

    battery_items = {c for items in batteries.values() for c in items}
    ref["outliers"] = {}
    for c in analysis:
        if c in battery_items:
            continue
        values = clean[c].dropna()
        if len(values) < 20 or values.nunique() < 11:
            continue
        x = values.to_numpy(dtype=float)
        scale = "raw"
        if x.min() > 0:
            raw = octile_skewness(x)
            if raw > 0.2 and abs(octile_skewness(np.log(x))) < raw:
                scale, x = "log", np.log(x)
        med_x = np.median(x)
        dev = np.abs(x - med_x)
        mad = np.median(dev)
        if mad > 0:
            z = 0.6745 * (x - med_x) / mad
        elif dev.mean() > 0:
            z = (x - med_x) / (1.253314 * dev.mean())
        else:
            continue
        hits = np.abs(z) > 3.5
        ref["outliers"][c] = {"scale": scale, "count": int(hits.sum()), "rows": [int(i) + 2 for i in values.index[hits]]}

    w = numbers["weight"]
    bad = w.isna() | (w <= 0)
    good = w[~bad].to_numpy(dtype=float)
    neff = good.sum() ** 2 / (good ** 2).sum()
    ref["weights"] = {"invalid": int(bad.sum()), "neff": float(neff), "deff": float(len(good) / neff), "ratio": float(good.max() / good.min())}

    ref["missingShare"] = {c: float(missing[c].mean()) for c in columns}
    share = row_missing / len(non_role)
    ref["mostlyEmptyRows"] = int((~empty & (share > 0.5)).sum())
    ref["constant"] = [c for c in columns if types[c] != "empty" and trimmed.loc[~missing[c], c].nunique() == 1]

    grid = [(0.5, 1, 1), (1.0, 3, 10), (2.5, 5, 30), (3.2, 11, 595), (0.1, 20, 200), (25.0, 11, 595), (150.0, 11, 595)]
    ref["fSurvival"] = [[f, d1, d2, float(stats.f.sf(f, d1, d2))] for f, d1, d2 in grid]
    tails = [(3, 20, 0.05), (1, 10, 0.3), (12, 40, 0.1), (40, 80, 0.2), (5, 5, 0.5), (0, 10, 0.2), (7, 600, 0.002)]
    ref["binomialTail"] = [[x, n, q, float(stats.binom.sf(x - 1, n, q))] for x, n, q in tails]
    vector = [1.0, 2.0, 3.0, 10.0, 25.0, 4.5, 7.25]
    ref["quantiles"] = {"values": vector, "octile": octile_skewness(vector),
                        "q25": float(np.percentile(vector, 25)), "q90": float(np.percentile(vector, 90))}

    text = json.dumps(ref, indent=1, allow_nan=False, default=float)
    OUT.write_text(
        "// Reference values from tools/crosscheck.py, an independent pandas implementation. Do not edit.\n"
        f"export const REFERENCE = {text};\n",
        encoding="utf-8",
        newline="\n",
    )
    print(f"wrote {OUT.relative_to(ROOT)}")
    print(json.dumps({k: ref[k] for k in ("exactDuplicates", "sameAnswers", "reusedIds", "codes", "textInNumeric", "spelling", "duration", "batteries", "gps", "weights")}, indent=1))
    print("outliers:", {c: (v["scale"], v["count"]) for c, v in ref["outliers"].items()})
    print("flagged interviewers:", {k: v["flags"] for k, v in ref["interviewers"].items() if v["flags"]})
    print("icc top:", sorted(((round(v["rho"], 4), c) for c, v in ref["icc"].items()), reverse=True)[:4])
    print("icc within areas top:", sorted(((round(v["adjusted"]["rho"], 4), round(v["adjusted"]["p"], 6), c)
                                           for c, v in ref["icc"].items() if "adjusted" in v), reverse=True)[:10])


if __name__ == "__main__":
    main()
