/* Survey Data Check: delimited-text parsing and table building. No DOM. */

const DELIMITERS = [',', ';', '\t', '|'];

function countOutsideQuotes(line, delimiter) {
  let n = 0;
  let quoted = false;
  for (const ch of line) {
    if (ch === '"') quoted = !quoted;
    else if (!quoted && ch === delimiter) n++;
  }
  return n;
}

/** Pick the delimiter that splits the first lines most consistently. */
export function detectDelimiter(text) {
  const lines = [];
  let quoted = false;
  let start = 0;
  for (let i = 0; i < text.length && lines.length < 25; i++) {
    const c = text.charCodeAt(i);
    if (c === 34) quoted = !quoted;
    else if (!quoted && (c === 10 || c === 13)) {
      if (i > start) lines.push(text.slice(start, i));
      if (c === 13 && text.charCodeAt(i + 1) === 10) i++;
      start = i + 1;
    }
  }
  if (lines.length < 25 && start < text.length) lines.push(text.slice(start));
  let best = ',';
  let bestScore = 0;
  for (const d of DELIMITERS) {
    const counts = lines.map(line => countOutsideQuotes(line, d));
    if (!counts.length || counts[0] === 0) continue;
    const consistent = counts.filter(c => c === counts[0]).length;
    const score = consistent * 10000 + counts[0];
    if (score > bestScore) {
      bestScore = score;
      best = d;
    }
  }
  return best;
}

/**
 * Parse delimited text (RFC 4180 quoting, any line ending). Blank lines are
 * skipped. Returns { rows, delimiter }.
 */
export function parseDelimited(text, delimiter) {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const d = delimiter || detectDelimiter(text);
  const dc = d.charCodeAt(0);
  const n = text.length;
  const rows = [];
  let row = [];
  let i = 0;
  const scanToEnd = from => {
    let k = from;
    while (k < n) {
      const cc = text.charCodeAt(k);
      if (cc === dc || cc === 10 || cc === 13) break;
      k++;
    }
    return k;
  };
  while (i < n) {
    let value;
    if (text.charCodeAt(i) === 34) {
      let j = i + 1;
      let segment = j;
      let parts = '';
      for (;;) {
        const q = text.indexOf('"', j);
        if (q === -1) {
          parts += text.slice(segment);
          j = n;
          break;
        }
        if (text.charCodeAt(q + 1) === 34) {
          parts += text.slice(segment, q + 1);
          j = q + 2;
          segment = j;
          continue;
        }
        parts += text.slice(segment, q);
        j = q + 1;
        break;
      }
      const k = scanToEnd(j);
      value = parts + text.slice(j, k);
      i = k;
    } else {
      const k = scanToEnd(i);
      value = text.slice(i, k);
      i = k;
    }
    row.push(value);
    if (i >= n) {
      rows.push(row);
      row = null;
      break;
    }
    const c = text.charCodeAt(i);
    if (c === dc) {
      i++;
      if (i >= n) {
        row.push('');
        rows.push(row);
        row = null;
      }
      continue;
    }
    i += c === 13 && text.charCodeAt(i + 1) === 10 ? 2 : 1;
    rows.push(row);
    row = [];
  }
  if (row && row.length) rows.push(row);
  return { rows: rows.filter(r => !(r.length === 1 && r[0] === '')), delimiter: d };
}

/**
 * Turn parsed rows (first row = column names) into a column-oriented table.
 * Row numbers follow spreadsheet convention: the header is row 1.
 */
export function buildTable(rows, meta = {}) {
  let start = 0;
  while (start < rows.length && rows[start].every(v => String(v ?? '').trim() === '')) start++;
  if (start >= rows.length) throw new Error('The file has no data.');
  const header = rows[start];
  const width = header.length;
  const names = [];
  const used = new Map();
  const emptyHeaders = [];
  const duplicateHeaders = [];
  header.forEach((h, j) => {
    let name = String(h ?? '').trim();
    if (!name) {
      name = `column_${j + 1}`;
      emptyHeaders.push(j);
    }
    if (used.has(name)) {
      duplicateHeaders.push(name);
      let k = used.get(name) + 1;
      while (used.has(`${name}_${k}`)) k++;
      used.set(name, k);
      name = `${name}_${k}`;
    }
    used.set(name, 1);
    names.push(name);
  });
  const cols = names.map(() => []);
  const ragged = [];
  for (let r = start + 1; r < rows.length; r++) {
    const row = rows[r];
    if (row.length !== width) {
      const extraFilled = row.length > width && row.slice(width).some(v => String(v ?? '').trim() !== '');
      if (row.length < width || extraFilled) ragged.push(cols[0].length);
    }
    for (let j = 0; j < width; j++) cols[j].push(j < row.length ? String(row[j] ?? '') : '');
  }
  if (!cols[0].length) throw new Error('The file has column names but no records.');
  return {
    names,
    cols,
    nRows: cols[0].length,
    headerRow: start + 1,
    ragged,
    emptyHeaders,
    duplicateHeaders,
    ...meta,
  };
}
