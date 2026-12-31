"""Run the browser test suite (docs/tests/) headless and exit non-zero if any test fails.

    python experiments/run_tests.py
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from browser import ROOT, run_page  # noqa: E402


def main() -> int:
    done = run_page("docs/tests/index.html?report", timeout=300)
    for r in done.get("results", []):
        if not r["ok"]:
            print(f"FAIL  {r['name']}\n      {r['detail'][:2000]}")
    print(f"{done.get('passed')} of {done.get('total')} browser tests passed")
    if done.get("ok"):
        # The paper quotes the number of tests.
        (ROOT / "results").mkdir(exist_ok=True)
        (ROOT / "results" / "browser_tests.json").write_text(
            json.dumps({"total": done["total"], "passed": done["passed"]}) + "\n", encoding="utf-8", newline="\n")
    return 0 if done.get("ok") else 1


if __name__ == "__main__":
    sys.exit(main())
