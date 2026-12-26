"""Generate the synthetic household survey used by Survey Data Check.

Every value is simulated from a fixed seed: the records describe no real
people, places or organisations. Problems are planted on purpose so the
browser tests can confirm that the checker finds them.

Writes
  docs/sample/household-survey-sample.csv   the sample offered on the page
  docs/assets/sample-data.js                the same text as an ES module
  docs/tests/planted.js                     what was planted, for the tests
  docs/tests/fixtures/sample.xlsx           the first 40 records as an Excel file

Run from the repository root:  python tools/make_sample.py
"""
from __future__ import annotations

import csv
import io
import json
import re
import zipfile
from datetime import datetime, timedelta
from pathlib import Path
from xml.sax.saxutils import escape

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
DOCS = ROOT / "docs"
SEED = 20261226
N = 600
ENUMERATORS = [f"E{i:02d}" for i in range(1, 13)]
REGIONS = ["Region A", "Region B", "Region C", "Region D"]
CENTRE = {
    "Region A": (1.32, 32.41),
    "Region B": (1.08, 32.77),
    "Region C": (1.51, 32.12),
    "Region D": (1.21, 32.95),
}
BASE_WEIGHT = {"Region A": 1.25, "Region B": 0.85, "Region C": 1.6, "Region D": 0.7}
REGION_EFFECT = {"Region A": 0.1, "Region B": -0.1, "Region C": 0.0, "Region D": 0.05}
NOTES = [
    "Respondent busy, finished on second visit",
    "Callback needed",
    "Household head absent",
    "Translated on site",
]
ITEMS = [f"q5_{k}" for k in range(1, 9)]
COLUMNS = [
    "submission_id", "enumerator", "region", "start_time", "end_time",
    "respondent_age", "sex", "household_size", "monthly_income",
    "food_expenditure", "distance_to_clinic_km", *ITEMS,
    "latitude", "longitude", "weight", "notes", "survey_version",
]
FAST = "E07"      # rushes interviews, straightlines and copies GPS points
LEADING = "E03"   # shifts satisfaction answers upwards


def hex_id(rng: np.random.Generator) -> str:
    s = "".join("0123456789abcdef"[k] for k in rng.integers(0, 16, 32))
    return f"{s[:8]}-{s[8:12]}-{s[12:16]}-{s[16:20]}-{s[20:]}"


def stamp(t: datetime) -> str:
    return t.strftime("%Y-%m-%dT%H:%M:%S")


def parse_stamp(s: str) -> datetime:
    return datetime.strptime(s, "%Y-%m-%dT%H:%M:%S")


def simulate(rng: np.random.Generator) -> list[dict[str, str]]:
    effect = {e: float(rng.normal(0, 0.15)) for e in ENUMERATORS}
    effect[LEADING] = 0.9
    c_lat, c_lon = CENTRE["Region C"]
    fake_points = [
        (c_lat + float(rng.normal(0, 0.02)), c_lon + float(rng.normal(0, 0.02)))
        for _ in range(3)
    ]
    records = []
    for i in range(N):
        e = ENUMERATORS[i % len(ENUMERATORS)]
        region = REGIONS[ENUMERATORS.index(e) // 3]
        start = datetime(2026, 3, 2) + timedelta(
            days=int(rng.integers(0, 15)),
            hours=int(rng.integers(8, 17)),
            minutes=int(rng.integers(0, 60)),
        )
        minutes = float(np.exp(rng.normal(np.log(11 if e == FAST else 38), 0.25)))
        end = start + timedelta(seconds=round(minutes * 60))
        income = int(round(float(np.exp(rng.normal(np.log(18000), 0.8))), -2))
        food = "" if rng.random() < 0.25 else str(int(round(income * float(rng.uniform(0.25, 0.55)), -2)))
        theta = float(rng.normal(effect[e] + REGION_EFFECT[region], 1))
        if e == FAST and rng.random() < 0.8:
            items = [4] * len(ITEMS)
        else:
            items = [
                int(min(5, max(1, round(3 + 0.9 * theta + float(rng.normal(0, 0.8))))))
                for _ in ITEMS
            ]
        if e == FAST and rng.random() < 0.7:
            lat, lon = fake_points[int(rng.integers(0, 3))]
        else:
            lat = CENTRE[region][0] + float(rng.normal(0, 0.05))
            lon = CENTRE[region][1] + float(rng.normal(0, 0.05))
        record = {
            "submission_id": hex_id(rng),
            "enumerator": e,
            "region": region,
            "start_time": stamp(start),
            "end_time": stamp(end),
            "respondent_age": str(int(min(92, 18 + round(float(rng.gamma(2.2, 9)))))),
            "sex": "Female" if rng.random() < 0.52 else "Male",
            "household_size": str(int(min(15, 1 + rng.poisson(3.4)))),
            "monthly_income": str(income),
            "food_expenditure": food,
            "distance_to_clinic_km": f"{max(0.2, round(float(rng.gamma(2, 2)), 1)):.1f}",
            **{item: str(v) for item, v in zip(ITEMS, items)},
            "latitude": f"{lat:.6f}",
            "longitude": f"{lon:.6f}",
            "weight": f"{BASE_WEIGHT[region] * float(rng.uniform(0.9, 1.1)):.4f}",
            "notes": NOTES[int(rng.integers(0, len(NOTES)))] if rng.random() < 0.1 else "",
            "survey_version": "v2.1",
        }
        records.append(record)
    return records


def plant(rng: np.random.Generator, records: list[dict[str, str]]) -> dict:
    """Plant known problems in disjoint sets of records."""
    pool = iter(rng.permutation(len(records)).tolist())

    def pick(k: int) -> list[int]:
        return [next(pool) for _ in range(k)]

    def ids(rows: list[int]) -> list[str]:
        return [records[r]["submission_id"] for r in rows]

    planted: dict[str, list[str]] = {}
    rows = pick(15)
    for r in rows:
        records[r]["monthly_income"] = "-99"
    planted["income_code"] = ids(rows)
    rows = pick(8)
    for r in rows:
        records[r]["distance_to_clinic_km"] = "999"
    planted["distance_code"] = ids(rows)
    rows = pick(2)
    for r in rows:
        records[r]["monthly_income"] = str(int(records[r]["monthly_income"]) * 100)
    planted["income_typo"] = ids(rows)
    rows = pick(1)
    records[rows[0]]["respondent_age"] = "210"
    planted["age_typo"] = ids(rows)
    rows = pick(1)
    records[rows[0]]["distance_to_clinic_km"] = "4500"
    planted["distance_typo"] = ids(rows)
    rows = pick(3)
    for r, text in zip(rows, ["five", "five", "6 people"]):
        records[r]["household_size"] = text
    planted["text_in_numeric"] = ids(rows)

    women = [r for r in pick(40) if records[r]["sex"] == "Female"][:9]
    men = [r for r in pick(40) if records[r]["sex"] == "Male"][:6]
    for r, text in zip(women, ["female"] * 6 + ["FEMALE"] * 3):
        records[r]["sex"] = text
    for r, text in zip(men, ["Male "] * 4 + ["male"] * 2):
        records[r]["sex"] = text
    planted["spelling"] = ids(women + men)

    rows = pick(2)
    for r in rows:
        start = parse_stamp(records[r]["start_time"])
        records[r]["end_time"] = stamp(start - timedelta(minutes=4))
    planted["end_before_start"] = ids(rows)
    rows = pick(3)
    for r in rows:
        start = parse_stamp(records[r]["start_time"])
        records[r]["end_time"] = stamp(start + timedelta(minutes=600 + int(rng.integers(0, 200))))
    planted["long_interview"] = ids(rows)

    rows = pick(3)
    for r in rows:
        records[r]["latitude"] = "0"
        records[r]["longitude"] = "0"
    planted["gps_zero"] = ids(rows)
    rows = pick(1)
    records[rows[0]]["latitude"] = "113.420000"
    planted["gps_out_of_range"] = ids(rows)
    rows = pick(2)
    for r in rows:
        records[r]["weight"] = "0"
    planted["weight_zero"] = ids(rows)

    exact = pick(4)
    copies = [dict(records[r]) for r in exact]
    planted["exact_duplicate"] = ids(exact)
    resubmitted = pick(3)
    for r in resubmitted:
        copy = dict(records[r])
        copy["submission_id"] = hex_id(rng)
        copies.append(copy)
    planted["same_answers_new_id"] = ids(resubmitted)
    takers, donors = pick(2), pick(2)
    for taker, donor in zip(takers, donors):
        records[taker]["submission_id"] = records[donor]["submission_id"]
    planted["reused_id"] = ids(donors)
    records.extend(copies)
    records.sort(key=lambda rec: rec["start_time"])
    return planted


def to_csv(records: list[dict[str, str]]) -> str:
    out = io.StringIO()
    writer = csv.DictWriter(out, fieldnames=COLUMNS, lineterminator="\n")
    writer.writeheader()
    writer.writerows(records)
    return out.getvalue()


def excel_serial(text: str) -> str:
    delta = parse_stamp(text) - datetime(1899, 12, 30)
    return repr(delta.days + delta.seconds / 86400)


def col_letter(j: int) -> str:
    s = ""
    j += 1
    while j:
        j, r = divmod(j - 1, 26)
        s = chr(65 + r) + s
    return s


NUMBER = re.compile(r"[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?")


def write_xlsx(path: Path, records: list[dict[str, str]]) -> None:
    """A minimal workbook covering shared strings, inline strings, numbers,
    booleans, a built-in date-time style and a custom date-time format."""
    header = [*COLUMNS, "consented"]
    strings: list[str] = []
    index: dict[str, int] = {}

    def shared(s: str) -> int:
        if s not in index:
            index[s] = len(strings)
            strings.append(s)
        return index[s]

    rows_xml = []
    for r, values in enumerate([header] + [[rec[c] for c in COLUMNS] + ["TRUE"] for rec in records], start=1):
        cells = []
        for j, v in enumerate(values):
            ref = f"{col_letter(j)}{r}"
            name = header[j]
            if r == 1:
                cells.append(f'<c r="{ref}" t="s"><v>{shared(v)}</v></c>')
            elif v == "":
                continue
            elif name == "start_time":
                cells.append(f'<c r="{ref}" s="1"><v>{excel_serial(v)}</v></c>')
            elif name == "end_time":
                cells.append(f'<c r="{ref}" s="2"><v>{excel_serial(v)}</v></c>')
            elif name == "consented":
                cells.append(f'<c r="{ref}" t="b"><v>1</v></c>')
            elif name == "region":
                cells.append(f'<c r="{ref}" t="inlineStr"><is><t>{escape(v)}</t></is></c>')
            elif NUMBER.fullmatch(v):
                cells.append(f'<c r="{ref}"><v>{v}</v></c>')
            else:
                cells.append(f'<c r="{ref}" t="s"><v>{shared(v)}</v></c>')
        rows_xml.append(f'<row r="{r}">{"".join(cells)}</row>')

    main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
    rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
    sheet = (
        f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
        f'<worksheet xmlns="{main}" xmlns:r="{rel}"><sheetData>{"".join(rows_xml)}</sheetData></worksheet>'
    )
    sst = "".join(f'<si><t xml:space="preserve">{escape(s)}</t></si>' for s in strings)
    files = {
        "[Content_Types].xml": (
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
            '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
            '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
            '<Default Extension="xml" ContentType="application/xml"/>'
            '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
            '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
            '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
            '<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>'
            "</Types>"
        ),
        "_rels/.rels": (
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
            "</Relationships>"
        ),
        "xl/workbook.xml": (
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
            f'<workbook xmlns="{main}" xmlns:r="{rel}"><workbookPr/>'
            '<sheets><sheet name="Interviews" sheetId="1" r:id="rId7"/></sheets></workbook>'
        ),
        "xl/_rels/workbook.xml.rels": (
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Id="rId8" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
            '<Relationship Id="rId7" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
            '<Relationship Id="rId9" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>'
            "</Relationships>"
        ),
        "xl/styles.xml": (
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
            f'<styleSheet xmlns="{main}">'
            '<numFmts count="1"><numFmt numFmtId="164" formatCode="yyyy\\-mm\\-dd&quot;T&quot;hh:mm:ss"/></numFmts>'
            '<cellXfs count="3"><xf numFmtId="0"/><xf numFmtId="22" applyNumberFormat="1"/>'
            '<xf numFmtId="164" applyNumberFormat="1"/></cellXfs></styleSheet>'
        ),
        "xl/sharedStrings.xml": (
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
            f'<sst xmlns="{main}" count="{len(strings)}" uniqueCount="{len(strings)}">{sst}</sst>'
        ),
        "xl/worksheets/sheet1.xml": sheet,
    }
    path.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(path, "w") as z:
        for name, text in files.items():
            # styles.xml is stored uncompressed to exercise both zip methods.
            method = zipfile.ZIP_STORED if name == "xl/styles.xml" else zipfile.ZIP_DEFLATED
            info = zipfile.ZipInfo(name, date_time=(2026, 12, 26, 0, 0, 0))
            info.compress_type = method
            z.writestr(info, text.encode("utf-8"))


def main() -> None:
    rng = np.random.default_rng(SEED)
    records = simulate(rng)
    planted = plant(rng, records)
    text = to_csv(records)

    sample = DOCS / "sample" / "household-survey-sample.csv"
    sample.parent.mkdir(parents=True, exist_ok=True)
    sample.write_text(text, encoding="utf-8", newline="")

    module = (
        "// Synthetic household survey generated by tools/make_sample.py. Do not edit.\n"
        f"export const SAMPLE_NAME = {json.dumps(sample.name)};\n"
        f"export const SAMPLE_CSV = {json.dumps(text)};\n"
    )
    (DOCS / "assets").mkdir(parents=True, exist_ok=True)
    (DOCS / "assets" / "sample-data.js").write_text(module, encoding="utf-8", newline="\n")

    counts = {
        "rows": len(records),
        "income_code": sum(r["monthly_income"] == "-99" for r in records),
        "distance_code": sum(r["distance_to_clinic_km"] == "999" for r in records),
        "text_in_numeric": sum(r["household_size"] in ("five", "6 people") for r in records),
        "spelling": sum(r["sex"] not in ("Female", "Male") for r in records),
        "gps_zero": sum(r["latitude"] == "0" for r in records),
    }
    payload = {"fast": FAST, "leading": LEADING, "battery": ITEMS, "counts": counts, "ids": planted}
    tests = DOCS / "tests"
    tests.mkdir(parents=True, exist_ok=True)
    (tests / "planted.js").write_text(
        "// Problems planted by tools/make_sample.py. Do not edit.\n"
        f"export const PLANTED = {json.dumps(payload, indent=2)};\n",
        encoding="utf-8",
        newline="\n",
    )
    write_xlsx(tests / "fixtures" / "sample.xlsx", records[:40])
    print(f"{len(records)} records, {len(COLUMNS)} columns -> {sample.relative_to(ROOT)}")
    print(json.dumps(counts))


if __name__ == "__main__":
    main()
