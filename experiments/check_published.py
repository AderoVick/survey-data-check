"""Check that the study's copy of the published interviewer rule matches the published engine.

The study scores the published rule by recomputing it (publishedFlags in
experiments/sim/study.js) from what the current engine reports. This script takes
the engine as it was released before the study (git commit PUBLISHED), runs it on
the first surveys of study A's main run and compares its own interviewer flags with the copy.

    python experiments/check_published.py      # needs the full git history

Writes results/published_check.json.
"""
from __future__ import annotations

import argparse
import io
import json
import shutil
import subprocess
import sys
import tarfile
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(HERE))
import browser  # noqa: E402
from run_study import MAIN_OFFSET  # noqa: E402

PUBLISHED = "668b4e5"  # the last release with the published rule

PAGE = """<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>Published rule check</title></head><body>
<script type="module">
import { parseDelimited, buildTable } from '../docs/assets/parse.js';
import { analyze } from '../docs/assets/engine.js';
import { interviewerSurvey } from './sim/generate.js';
import { publishedFlags, CELLS_A, SEED } from './sim/study.js';
const q = new URLSearchParams(location.search);
const reps = Number(q.get('reps')), offset = Number(q.get('offset'));
const post = (p, b) => fetch(p, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b),
});
try {
  let interviewers = 0, mismatch = 0, flagged = 0, surveys = 0;
  for (let c = 0; c < CELLS_A.length; c++) {
    for (let rep = 0; rep < reps; rep++) {
      const { csv } = interviewerSurvey({ ...CELLS_A[c], seed: SEED + offset + 1000003 * c + rep });
      const parsed = parseDelimited(csv);
      const table = buildTable(parsed.rows, { format: 'CSV', delimiter: parsed.delimiter });
      const r = analyze(table, { now: Date.UTC(2026, 11, 31) });
      surveys++;
      for (const row of r.interviewers.rows) {
        interviewers++;
        if (row.flags.length) flagged++;
        if (publishedFlags(row, r.interviewers.overall).join() !== row.flags.join()) mismatch++;
      }
    }
  }
  await post('/__done', { ok: true, surveys, interviewers, flagged, mismatch });
} catch (e) { await post('/__done', { ok: false, error: String(e && e.stack || e) }); }
</script></body></html>
"""


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--reps", type=int, default=25, help="surveys per cell of study A (default 25)")
    args = parser.parse_args()
    archive = subprocess.run(["git", "archive", PUBLISHED, "docs"],
                             cwd=ROOT, capture_output=True, check=True).stdout
    with tempfile.TemporaryDirectory() as tmp:
        site = Path(tmp)
        with tarfile.open(fileobj=io.BytesIO(archive)) as tar:
            tar.extractall(site, filter="data")
        (site / "experiments" / "sim").mkdir(parents=True)
        for name in ("generate.js", "study.js"):
            shutil.copy(HERE / "sim" / name, site / "experiments" / "sim" / name)
        (site / "experiments" / "check.html").write_text(PAGE, encoding="utf-8")
        browser.ROOT = site
        result = browser.run_page(f"experiments/check.html?reps={args.reps}&offset={MAIN_OFFSET}", timeout=1800)
    if not result.get("ok"):
        raise SystemExit(result.get("error", "the check page failed"))
    out = {"published_commit": PUBLISHED, "offset": MAIN_OFFSET, "reps_per_cell": args.reps,
           **{k: result[k] for k in ("surveys", "interviewers", "flagged", "mismatch")}}
    target = ROOT / "results" / "published_check.json"
    target.write_text(json.dumps(out, indent=1) + "\n", encoding="utf-8", newline="\n")
    print(json.dumps(out))
    return 1 if out["mismatch"] else 0


if __name__ == "__main__":
    raise SystemExit(main())
