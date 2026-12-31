"""Prepare the Zenodo deposit: metadata in deposit/zenodo.json and the paper bundle zip.

Nothing is uploaded. The author uploads deposit/survey-data-check-paper.zip (or its
contents) from the Zenodo account and pastes the metadata. When Zenodo assigns a
DOI, set "paperDoi" in project.json and rebuild the paper and site.

Run after build_paper.py and build_site.py:

    python experiments/build_deposit.py
"""
from __future__ import annotations

import json
import re
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEPOSIT = ROOT / "deposit"
NAME = "survey-data-check"
ZIP_NAME = f"{NAME}-paper.zip"

# Keep an explicit manifest so the extracted archive can rebuild itself without
# Git and new local files (e.g. credentials, uploads or scratch data) stay out.
BUNDLE = {
    ".": (
        "project.json", "README.md", "LICENSE", "CITATION.cff", "CITATION.bib", "requirements.txt",
        "requirements-study.txt", "requirements-dev.txt", ".gitignore", ".flake8",
    ),
    ".github/workflows": ("validation.yml",),
    "deposit": ("zenodo.json",),
    "docs": ("index.html", "paper.html", "paper.pdf", "brief.html", "CITATION.bib", ".nojekyll"),
    "docs/assets": (
        "app.js", "cleaning.js", "engine.js", "parse.js", "sample-data.js", "stats.js", "xlsx.js",
        "style.css", "paper.css", "brief-print.css", "favicon.svg",
    ),
    "docs/figures": ("fig1_caught.png", "fig2_false_alarms.png", "fig3_icc_flags.png", "fig4_estimates.png"),
    "docs/sample": ("household-survey-sample.csv",),
    "docs/tests": ("index.html", "run.js", "planted.js", "reference.js", "tests.css"),
    "docs/tests/fixtures": ("sample.xlsx",),
    "experiments": (
        "browser.py", "build_deposit.py", "build_paper.py", "build_pdf.py", "build_site.py", "harness.html",
        "check_published.py", "make_figures.py", "run_study.py", "run_tests.py", "summarize.py", "tune.py",
    ),
    "experiments/sim": ("generate.js", "study.js"),
    "paper": ("paper.template.md", "paper.md"),
    "results": (
        "study_a.csv.gz", "study_b.csv.gz", "tuning_a.csv.gz", "run.json", "tuning.json", "tuning.csv",
        "summary_a.csv", "summary_b.csv", "key_numbers.json", "browser_tests.json", "published_check.json",
    ),
    "site": ("brief.template.html", "paper.template.html", "research.template.html"),
    "tests": ("test_study.py",),
    "tools": ("crosscheck.py", "make_sample.py"),
}


def abstract_text(md: str) -> str:
    m = re.search(r"^## Abstract\s*\n+(.+?)\n\n", md, re.S | re.M)
    if not m:
        raise SystemExit("could not find the abstract in paper/paper.md")
    text = m.group(1).strip()
    text = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", text)  # links -> link text
    return re.sub(r"[*_]", "", text)


def keywords(md: str) -> list[str]:
    m = re.search(r"^\*\*Keywords\*\*\s*·\s*(.+)$", md, re.M)
    if not m:
        raise SystemExit("could not find the keywords in paper/paper.md")
    return [k.strip() for k in m.group(1).split(",") if k.strip()]


def metadata() -> dict:
    md = (ROOT / "paper" / "paper.md").read_text(encoding="utf-8")
    title = re.search(r'^title:\s*"(.+)"\s*$', md, re.M).group(1)
    date = re.search(r"^date-released:\s*(\d{4}-\d{2}-\d{2})\s*$",
                     (ROOT / "CITATION.cff").read_text(encoding="utf-8"), re.M).group(1)
    version = re.search(r"^version:\s*['\"]?([^'\"\n]+)", (ROOT / "CITATION.cff").read_text(encoding="utf-8"),
                        re.M).group(1).strip()
    base = f"https://aderovick.github.io/{NAME}/"
    return {
        "metadata": {
            "title": title,
            "publication_date": date,
            "resource_type": {"id": "publication-preprint"},
            "creators": [{
                "person_or_org": {
                    "type": "personal",
                    "given_name": "Victor Odhiambo",
                    "family_name": "Adero",
                    "identifiers": [{"scheme": "orcid", "identifier": "0009-0004-9707-9954"}],
                },
            }],
            "description": abstract_text(md),
            "rights": [{"id": "cc-by-4.0"}],
            "languages": [{"id": "eng"}],
            "subjects": [{"subject": k} for k in keywords(md)],
            "version": version,
            "related_identifiers": [
                {"identifier": f"https://github.com/AderoVick/{NAME}", "scheme": "url",
                 "relation_type": {"id": "issupplementedby"}, "resource_type": {"id": "software"}},
                {"identifier": base + "paper.html", "scheme": "url",
                 "relation_type": {"id": "isidenticalto"}, "resource_type": {"id": "publication-preprint"}},
            ],
            "notes": ("Includes the paper (PDF and HTML), a two-page brief, the source of the paper, "
                      "the Survey Data Check tool and its tests, the simulation code, the saved simulation "
                      "records and summaries, and the synthetic sample survey. All data are synthetic. "
                      "Code: MIT licence. "
                      "Paper, figures, data and results: CC BY 4.0."),
        },
        "access": {"record": "public", "files": "public"},
        "files": {"enabled": True},
    }


def bundle_files() -> list[Path]:
    out: list[Path] = []
    for folder, names in BUNDLE.items():
        for name in names:
            path = ROOT / folder / name
            if not path.is_file() or path.resolve() != path:
                raise SystemExit(f"missing or redirected bundle file: {path.relative_to(ROOT)}")
            out.append(path)
    return out


def main() -> None:
    DEPOSIT.mkdir(exist_ok=True)
    meta = DEPOSIT / "zenodo.json"
    content = json.dumps(metadata(), indent=2, ensure_ascii=False) + "\n"
    if not meta.exists() or meta.read_text(encoding="utf-8") != content:
        meta.write_text(content, encoding="utf-8", newline="\n")
    files = bundle_files()
    target = DEPOSIT / ZIP_NAME
    with zipfile.ZipFile(target, "w", compression=zipfile.ZIP_DEFLATED) as z:
        for path in files:
            z.write(path, f"{NAME}-paper/" + path.relative_to(ROOT).as_posix())
    size = target.stat().st_size / 1e6
    print(f"deposit/zenodo.json ready; {target.name}: {len(files)} files, {size:.1f} MB")


if __name__ == "__main__":
    main()
