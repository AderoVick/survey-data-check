/*
 * Survey Data Check: write a pandas script that applies the safe, mechanical
 * fixes (exact duplicates, missing-value codes, spelling variants) and lists
 * everything that needs a person's decision as REVIEW comments.
 */

const py = value => JSON.stringify(String(value));

function rowList(rows, max = 20) {
  const shown = rows.slice(0, max).join(', ');
  return rows.length > max ? `${shown} and ${rows.length - max} more` : shown;
}

export function pythonScript(report, fileName, delimiter, today = new Date()) {
  const isExcel = /\.xlsx$/i.test(fileName);
  const source = isExcel ? fileName.replace(/\.xlsx$/i, '.csv') : fileName;
  const sep = delimiter && delimiter !== ',' && !isExcel ? `, sep=${py(delimiter)}` : '';
  const { cleaning } = report;
  const date = today.toISOString().slice(0, 10);
  const L = [];
  L.push(`# Cleaning steps for ${fileName.replace(/[\r\n]/g, ' ')}`);
  L.push(`# Written by Survey Data Check (https://aderovick.github.io/survey-data-check/) on ${date}.`);
  L.push('# Read each step before you run it. Row numbers refer to the original file, where the');
  L.push('# header is row 1. Lines marked REVIEW need a decision from you and change nothing.');
  if (isExcel) L.push('# Save the first sheet of the workbook as CSV with the name below before running this.');
  L.push('from pathlib import Path');
  L.push('');
  L.push('import pandas as pd');
  L.push('');
  L.push(`SOURCE = Path(${py(source)})`);
  L.push(`df = pd.read_csv(SOURCE, dtype=str, keep_default_na=False${sep})`);
  L.push('print(f"Read {len(df):,} records")');
  let step = 1;
  if (cleaning.exactRows.length) {
    L.push('');
    L.push(`# ${step++}. Drop ${cleaning.exactRows.length} exact duplicate record(s), keeping the first copy.`);
    L.push(`#    Rows ${rowList(cleaning.exactRows)}.`);
    L.push('df = df.drop_duplicates(keep="first").reset_index(drop=True)');
  }
  if (cleaning.codes.length) {
    L.push('');
    L.push(`# ${step++}. Blank out missing-value codes stored as numbers.`);
    L.push('def blank_code(column, code):');
    L.push('    values = pd.to_numeric(df[column].str.strip(), errors="coerce")');
    L.push('    df.loc[values == code, column] = ""');
    L.push('');
    for (const c of cleaning.codes) L.push(`blank_code(${py(c.column)}, ${c.code})  # ${c.count} value(s)`);
  }
  if (cleaning.spelling.length) {
    L.push('');
    L.push(`# ${step++}. Use one spelling for each category.`);
    for (const s of cleaning.spelling) {
      const pairs = Object.entries(s.map).map(([from, to]) => `${py(from)}: ${py(to)}`).join(', ');
      L.push(`df[${py(s.column)}] = df[${py(s.column)}].replace({${pairs}})`);
    }
  }
  if (step === 1) {
    L.push('');
    L.push('# No automatic fixes were needed.');
  }
  const automatic = new Set(['exact-duplicates', 'codes', 'spelling']);
  const review = report.findings.filter(f => !automatic.has(f.id) && f.severity !== 'info');
  if (review.length) {
    L.push('');
    L.push('# Still to decide (see the flagged-rows file from Survey Data Check for details):');
    for (const f of review) {
      const rows = f.rowNumbers.length ? ` Rows ${rowList(f.rowNumbers, 12)}.` : '';
      L.push(`# REVIEW: ${f.title}.${rows}`.replace(/[\r\n]/g, ' '));
    }
  }
  L.push('');
  L.push('OUT = SOURCE.with_name(SOURCE.stem + "_cleaned.csv")');
  L.push('df.to_csv(OUT, index=False)');
  L.push('print(f"Wrote {len(df):,} records to {OUT}")');
  return `${L.join('\n')}\n`;
}

/** CSV of every flagged cell, with a byte-order mark so spreadsheet programs read UTF-8. */
export function flaggedCsv(report) {
  const esc = v => {
    let s = String(v ?? '');
    // Keep spreadsheet programs from running answers that look like formulas.
    if (/^[=@\t\r]/.test(s) || /^[+-][^\d.]/.test(s)) s = `'${s}`;
    return /[",\r\n]/.test(s) || /^\s|\s$/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [['row', 'severity', 'check', 'column', 'value', 'note'].join(',')];
  for (const f of report.flagged) lines.push([f.row, f.severity, f.check, f.column, f.value, f.note].map(esc).join(','));
  return `\ufeff${lines.join('\r\n')}\r\n`;
}
