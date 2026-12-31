"""Run the simulation study with the tool's own engine and save every record.

    python experiments/run_study.py            # full study, about 40 minutes
    python experiments/run_study.py --reps 5   # quick check of the pipeline
    python experiments/run_study.py --tune     # the tuning run for the revised rule

Writes results/study_a.csv.gz (one row per simulated survey) and
results/study_b.csv.gz (one row per question of each simulated survey), plus
results/run.json with the run's settings and timings. With --tune it writes
results/tuning_a.csv.gz instead. The pilot runs that shaped the revised rules used
the first 40 seeds of each cell (offset 0); the main run and the tuning run use
seeds that no other run used. The surveys
come from experiments/sim/generate.js and are checked by docs/assets/engine.js,
the same file the live tool runs, inside a headless browser.
"""

from __future__ import annotations

import argparse
import csv
import gzip
import json
import platform
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from browser import ROOT, find_browser, run_page  # noqa: E402

RESULTS = ROOT / "results"
REPS = {"A": 400, "B": 250}
# Seeds are SEED + offset + a cell term + the replicate (experiments/sim/study.js).
# The pilots used offset 0 and replicates 0-39; the main run starts beyond them,
# and the tuning run draws its surveys from seeds that neither uses.
MAIN_OFFSET = 1_000
TUNE_OFFSET, TUNE_REPS = 500_000_000, 150


def run(study: str, reps: int, out: Path, offset: int = 0) -> dict:
    records: list[dict] = []
    timings: list[float] = []

    def take(chunk: dict) -> None:
        records.extend(chunk["records"])
        timings.append(chunk["ms"])
        print(f"  study {study}: cell {chunk['cell'] + 1} done in {chunk['ms'] / 1000:.1f} s", flush=True)

    t0 = time.monotonic()
    done = run_page(f"experiments/harness.html?study={study}&reps={reps}&offset={offset}", on_chunk=take)
    if not done.get("ok"):
        raise RuntimeError(f"study {study} failed in the browser:\n{done.get('error')}")
    fields = list(records[0])
    # Fixed line endings and gzip time stamp, so the same run gives the same bytes.
    with open(out, "wb") as raw, gzip.GzipFile(filename="", mode="wb", fileobj=raw, mtime=0) as gz:
        text = []
        writer = csv.DictWriter(_Lines(text), fieldnames=fields, lineterminator="\n")
        writer.writeheader()
        for r in records:
            writer.writerow({k: _fmt(v) for k, v in r.items()})
        gz.write("".join(text).encode("utf-8"))
    return {"records": len(records), "seconds": round(time.monotonic() - t0, 1), "cells": len(timings)}


class _Lines:
    def __init__(self, sink: list[str]) -> None:
        self.sink = sink

    def write(self, s: str) -> None:
        self.sink.append(s)


def _fmt(v):
    if isinstance(v, float):
        return repr(v)  # shortest text that reads back to the same double
    return v


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--reps", type=int, default=None,
                        help="replicates per cell (default: 400 for study A, 250 for study B)")
    parser.add_argument("--out", type=Path, default=RESULTS)
    parser.add_argument("--tune", action="store_true", help="run study A on the tuning seeds only")
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    if args.tune:
        reps = args.reps or TUNE_REPS
        info = {"reps": reps, "offset": TUNE_OFFSET,
                **run("A", reps, args.out / "tuning_a.csv.gz", offset=TUNE_OFFSET)}
        (args.out / "tuning.json").write_text(json.dumps(info, indent=1) + "\n", encoding="utf-8", newline="\n")
        print(json.dumps(info, indent=1))
        return
    info = {"browser": Path(find_browser() or "none").name, "python": platform.python_version(),
            "offset": MAIN_OFFSET, "studies": {}}
    for study in ("A", "B"):
        reps = args.reps or REPS[study]
        print(f"study {study}: {reps} replicates per cell", flush=True)
        out = args.out / f"study_{study.lower()}.csv.gz"
        info["studies"][study] = {"reps": reps, **run(study, reps, out, offset=MAIN_OFFSET)}
    (args.out / "run.json").write_text(json.dumps(info, indent=1) + "\n", encoding="utf-8", newline="\n")
    print(json.dumps(info, indent=1))


if __name__ == "__main__":
    main()
