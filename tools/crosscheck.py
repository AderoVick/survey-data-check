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

    def summarise(index: pd.Index) -> dict:
        d = minutes[index]
        d = d[d > 0]
        elig = int(eligible[index].sum())
        gps = int(valid[index].sum())
        return {
            "n": int(len(index)),
            "medianMinutes": float(d.median()) if len(d) else float("nan"),
            "durations": int(len(d)),
            "straightRate": straight[index].sum() / elig if elig else float("nan"),
            "straight": int(straight[index].sum()),
            "missingRate": row_missing[index].sum() / (len(index) * len(non_role)),
            "sharedGpsRate": clustered[index].sum() / gps if gps else float("nan"),
            "sharedGps": int(clustered[index].sum()),
        }

    overall = summarise(raw.index)
    ref["interviewers"] = {}
    group_key = trimmed.loc[~missing["enumerator"], "enumerator"]
    for name, index in group_key.groupby(group_key).groups.items():
        s = summarise(pd.Index(index))
        flags = []
        if s["durations"] >= 5 and s["medianMinutes"] < 0.5 * overall["medianMinutes"]:
            flags.append("fast")
        if s["straight"] >= 3 and s["straightRate"] > max(3 * overall["straightRate"], overall["straightRate"] + 0.1):
            flags.append("straightlining")
        if s["missingRate"] > overall["missingRate"] + 0.1 and s["missingRate"] > 2 * overall["missingRate"]:
            flags.append("missing")
        if s["sharedGps"] >= 3 and s["sharedGpsRate"] > 0.2:
            flags.append("gps")
        ref["interviewers"][name] = {k: finite_or_none(s[k]) for k in ("n", "medianMinutes", "straightRate", "missingRate", "sharedGpsRate")}
        ref["interviewers"][name]["n"] = s["n"]
        ref["interviewers"][name]["flags"] = flags

    ref["icc"] = {}
    for c in analysis:
        frame = pd.DataFrame({"g": trimmed["enumerator"], "y": clean[c]})[~missing["enumerator"] & clean[c].notna()]
        groups = frame.groupby("g")["y"]
        sizes_g = groups.size()
        k, N = len(sizes_g), int(sizes_g.sum())
        if k < 2 or N <= k:
            continue
        means = groups.mean()
        grand = frame["y"].mean()
        ssb = float((sizes_g * (means - grand) ** 2).sum())
        ssw = float(((frame["y"] - frame["g"].map(means)) ** 2).sum())
        msb, msw = ssb / (k - 1), ssw / (N - k)
        if not msw > 0:
            continue
        n0 = (N - float((sizes_g ** 2).sum()) / N) / (k - 1)
        rho = (msb - msw) / (msb + (n0 - 1) * msw)
        f = msb / msw
        ref["icc"][c] = {"rho": rho, "F": f, "p": float(stats.f.sf(f, k - 1, N - k)), "k": k, "N": N}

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


if __name__ == "__main__":
    main()
