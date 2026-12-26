/*
 * Survey Data Check: the analysis engine. Pure functions, no DOM, so the same
 * code runs in the page and in the tests. Every rule and threshold used is in
 * RULES below and is described on the page under "What it checks".
 */
import { quantileSorted, sortedCopy, median, mean, sampleSd, octileSkewness, fSurvival } from './stats.js';

export const MISSING_TOKENS = ['', 'na', 'n/a', 'nan', 'null', 'none', '.', '-', '#n/a'];
const MISSING = new Set(MISSING_TOKENS);
export const CANDIDATE_CODES = [-9, -99, -999, -9999, -8, -88, -888, -98, -97, -77, -777, 77, 88, 97, 98, 99, 777, 888, 999, 9999, 99999];
const CODES = new Set(CANDIDATE_CODES);

export const RULES = {
  numericShare: 0.95, // a column is numeric if at least this share of its values are numbers
  dateShare: 0.95,
  categoricalLevels: 30,
  codeFence: 3, // a code must lie beyond Q1 - 3 IQR or Q3 + 3 IQR of the other values
  codeMinCount: 2,
  outlierZ: 3.5, // modified z-score cut-off (Iglewicz and Hoaglin)
  outlierMinValues: 20,
  outlierMinDistinct: 11,
  // A positive column is checked on the log scale when its octile skewness exceeds this and the log
  // reduces it. 0.2 is the octile skewness of a log-normal with sigma 0.35 (moment skewness 1.1).
  logSkew: 0.2,
  shortShare: 1 / 3, // interviews shorter than a third of the median length
  longFactor: 3,
  longMinutes: 120,
  batteryItems: 5,
  batteryLevels: 11,
  fastInterviewer: 0.5, // interviewer median length below half the overall median
  straightlineFactor: 3,
  straightlineMargin: 0.1,
  missingMargin: 0.1,
  gpsCluster: 3,
  gpsShare: 0.2,
  iccFlag: 0.05,
  iccP: 0.01,
  highMissing: 0.2,
  mostlyEmpty: 0.5,
  idUnique: 0.9,
  interviewerMinLoad: 5,
};

export const ROLE_KEYS = ['id', 'enumerator', 'start', 'end', 'duration', 'weight', 'lat', 'lon'];
export const ROLE_LABELS = {
  id: 'Record ID',
  enumerator: 'Interviewer',
  start: 'Start time',
  end: 'End time',
  duration: 'Interview length',
  weight: 'Sampling weight',
  lat: 'Latitude',
  lon: 'Longitude',
};
const ROLE_PATTERNS = {
  id: /(^|_)(id|uuid|key)$|^instanceid$|^hhid$|^(record|case|respondent|household|submission)_?(no|number)$/,
  enumerator: /enumerator|interviewer|fieldworker|field_worker|surveyor|data_collector|^enum(_?(id|name|code))?$/,
  start: /^(interview_)?start(_?time|_?datetime|_date_time)?$/,
  end: /^(interview_)?end(_?time|_?datetime|_date_time)?$/,
  duration: /duration|interview_length|length_of_interview|time_taken|interview_minutes/,
  weight: /^(w|wt|wgt|weight|weights|sampling_weight|sample_weight|survey_weight|final_weight|pweight|hh_?weight|hh_?wt)$/,
  lat: /^(_?gps_?)?(lat|latitude)$|_latitude$/,
  lon: /^(_?gps_?)?(lon|lng|long|longitude)$|_longitude$/,
};

const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;
export function toNumber(value, decimalComma = false) {
  let s = String(value).trim();
  if (decimalComma && /^[+-]?\d+,\d+$/.test(s)) s = s.replace(',', '.');
  return NUMBER.test(s) ? Number(s) : NaN;
}

const DATETIME = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(\.\d+)?)?)?\s*(Z|[+-]\d{2}:?\d{2})?$/;
/** Milliseconds since 1970 for ISO 8601 dates and times; text without a zone is read as UTC. */
export function toTime(value) {
  const m = DATETIME.exec(String(value).trim());
  if (!m) return NaN;
  const [y, mo, d] = [+m[1], +m[2] - 1, +m[3]];
  const day = new Date(Date.UTC(y, mo, d));
  if (day.getUTCFullYear() !== y || day.getUTCMonth() !== mo || day.getUTCDate() !== d) return NaN;
  let t = Date.UTC(y, mo, d, +(m[4] || 0), +(m[5] || 0), +(m[6] || 0), m[7] ? Math.round(parseFloat(m[7]) * 1000) : 0);
  if (m[8] && m[8] !== 'Z') {
    const sign = m[8][0] === '-' ? -1 : 1;
    t -= sign * (+m[8].slice(1, 3) * 60 + +m[8].slice(-2)) * 60000;
  }
  return t;
}

export const normalizeName = name => String(name).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
export const isMissing = value => MISSING.has(String(value ?? '').trim().toLowerCase());

export function profileColumn(name, raw, decimalComma = false) {
  const n = raw.length;
  const nums = new Float64Array(n).fill(NaN);
  const miss = new Uint8Array(n);
  const counts = new Map();
  let missing = 0;
  let numeric = 0;
  let dates = 0;
  for (let i = 0; i < n; i++) {
    const s = String(raw[i] ?? '').trim();
    if (MISSING.has(s.toLowerCase())) {
      miss[i] = 1;
      missing++;
      continue;
    }
    counts.set(s, (counts.get(s) || 0) + 1);
    const x = toNumber(s, decimalComma);
    if (!Number.isNaN(x)) {
      nums[i] = x;
      numeric++;
    } else if (!Number.isNaN(toTime(s))) dates++;
  }
  const present = n - missing;
  let type;
  if (!present) type = 'empty';
  else if (numeric >= RULES.numericShare * present) type = 'numeric';
  else if (dates >= RULES.dateShare * present) type = 'datetime';
  else if (counts.size <= RULES.categoricalLevels || counts.size <= 0.05 * present) type = 'categorical';
  else type = 'text';
  let integer = false;
  if (type === 'numeric') {
    integer = true;
    for (let i = 0; i < n; i++) {
      if (!Number.isNaN(nums[i]) && !Number.isInteger(nums[i])) {
        integer = false;
        break;
      }
    }
  }
  return { name, key: normalizeName(name), type, n, missing, present, distinct: counts.size, counts, nums, miss, integer };
}

export function emptyRoles() {
  return Object.fromEntries(ROLE_KEYS.map(k => [k, null]));
}

/** Guess which columns hold the ID, interviewer, times, weight and GPS from their names and contents. */
export function detectRoles(profiles) {
  const roles = emptyRoles();
  const used = new Set();
  const assign = (role, accept) => {
    for (let j = 0; j < profiles.length; j++) {
      const p = profiles[j];
      if (used.has(j) || !ROLE_PATTERNS[role].test(p.key) || !accept(p)) continue;
      roles[role] = j;
      used.add(j);
      return;
    }
  };
  assign('id', p => p.type !== 'empty' && p.distinct >= RULES.idUnique * p.present);
  assign('enumerator', p => p.type !== 'empty' && p.type !== 'datetime' && p.distinct >= 2 && p.present / p.distinct >= RULES.interviewerMinLoad);
  assign('start', p => p.type === 'datetime');
  assign('end', p => p.type === 'datetime');
  assign('duration', p => p.type === 'numeric');
  assign('weight', p => p.type === 'numeric');
  assign('lat', p => p.type === 'numeric');
  assign('lon', p => p.type === 'numeric');
  return roles;
}

const fmtInt = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
export function formatNumber(x, digits = 2) {
  if (x == null || Number.isNaN(x)) return '–';
  if (!Number.isFinite(x)) return x > 0 ? '∞' : '−∞';
  const abs = Math.abs(x);
  let s;
  if (Number.isInteger(x) && abs < 1e15) s = fmtInt.format(x);
  else if (abs >= 1000) s = fmtInt.format(Math.round(x));
  else if (abs >= 100) s = x.toFixed(Math.min(digits, 1));
  else if (abs >= 1 || abs === 0) s = x.toFixed(digits);
  else s = x.toPrecision(Math.max(2, digits));
  return s.replace(/^-/, '−');
}
export const formatFixed = (x, digits) => (Number.isFinite(x) ? x.toFixed(digits).replace(/^-/, '−') : '–');
export const formatPercent =(share, digits = 1) => (Number.isNaN(share) ? '–' : `${(share * 100).toFixed(digits)}%`);
const plural = (n, one, many = `${one}s`) => `${fmtInt.format(n)} ${n === 1 ? one : many}`;

function minOf(values) {
  let m = Infinity;
  for (const x of values) if (x < m) m = x;
  return m;
}

function maxOf(values) {
  let m = -Infinity;
  for (const x of values) if (x > m) m = x;
  return m;
}

function groupBy(indices, keyOf) {
  const map = new Map();
  for (const i of indices) {
    const k = keyOf(i);
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(i);
  }
  return map;
}

/** Interviewer intraclass correlation (one-way ANOVA estimator) with its F test. */
export function interviewerIcc(groups) {
  let N = 0;
  let sum = 0;
  let sumSq = 0;
  const stats = [];
  for (const ys of groups) {
    if (!ys.length) continue;
    const m = mean(ys);
    stats.push({ n: ys.length, m });
    N += ys.length;
    sum += m * ys.length;
    sumSq += ys.length * ys.length;
  }
  const k = stats.length;
  if (k < 2 || N <= k) return null;
  const grand = sum / N;
  let ssb = 0;
  for (const s of stats) ssb += s.n * (s.m - grand) ** 2;
  let ssw = 0;
  let gi = 0;
  for (const ys of groups) {
    if (!ys.length) continue;
    const m = stats[gi++].m;
    for (const y of ys) ssw += (y - m) ** 2;
  }
  const msb = ssb / (k - 1);
  const msw = ssw / (N - k);
  if (!(msw > 0)) return null;
  const n0 = (N - sumSq / N) / (k - 1);
  const rho = (msb - msw) / (msb + (n0 - 1) * msw);
  const F = msb / msw;
  const p = fSurvival(F, k - 1, N - k);
  const workload = N / k;
  const deff = 1 + (workload - 1) * Math.max(0, rho);
  return { rho, F, p, k, N, workload, deff, neff: N / deff };
}

/**
 * Run every check on a table from buildTable(). options.roles overrides the
 * detected column roles; options.now sets "today" for the future-date check.
 */
export function analyze(table, options = {}) {
  const { names, cols, nRows } = table;
  const nCols = names.length;
  const rowNumber = i => i + (table.headerRow || 1) + 1;
  const decimalComma = table.delimiter === ';';
  const profiles = names.map((name, j) => profileColumn(name, cols[j], decimalComma));
  const roles = options.roles ? { ...emptyRoles(), ...options.roles } : detectRoles(profiles);
  const roleColumns = new Set(ROLE_KEYS.map(k => roles[k]).filter(j => j != null));
  const nonRole = [...Array(nCols).keys()].filter(j => !roleColumns.has(j));
  const findings = [];
  const passed = [];
  const skipped = [];
  const flagged = [];
  const metrics = { rows: nRows, cols: nCols };
  const cleaning = { exactRows: [], codes: [], spelling: [] };

  const flag = (i, check, severity, j, note) =>
    flagged.push({ row: rowNumber(i), check, severity, column: j == null ? '' : names[j], value: j == null ? '' : cols[j][i], note });
  const add = finding => {
    findings.push({ rows: [], table: null, ...finding, rowNumbers: (finding.rows || []).map(rowNumber) });
  };
  const listRows = (rows, max = 15) => {
    const shown = rows.slice(0, max).map(rowNumber).join(', ');
    return rows.length > max ? `${shown} and ${fmtInt.format(rows.length - max)} more` : shown;
  };

  // ---------------------------------------------------------------- structure
  if (table.ragged?.length) {
    add({ id: 'ragged', severity: 'fix', title: `${plural(table.ragged.length, 'row')} with the wrong number of fields`,
      body: `These rows have more or fewer fields than the header row (rows ${listRows(table.ragged)}). Usually a delimiter or a line break inside an answer was not quoted, so values have slipped into the wrong columns.`,
      rows: table.ragged, why: 'Shifted values corrupt every column to the right of the problem.' });
    table.ragged.forEach(i => flag(i, 'Wrong number of fields', 'fix', null, 'Row has more or fewer fields than the header'));
  } else passed.push('Every row has the same number of fields as the header.');
  if (table.emptyHeaders?.length) {
    add({ id: 'empty-header', severity: 'review', title: `${plural(table.emptyHeaders.length, 'column')} without a name`,
      body: `Named here as ${table.emptyHeaders.map(j => names[j]).join(', ')}.`, why: 'Unnamed columns are easy to drop or mislabel during analysis.' });
  }
  if (table.duplicateHeaders?.length) {
    add({ id: 'duplicate-header', severity: 'review', title: `Repeated column ${table.duplicateHeaders.length === 1 ? 'name' : 'names'}`,
      body: `${[...new Set(table.duplicateHeaders)].join(', ')} appear more than once; later copies were renamed with a number.`,
      why: 'Most analysis software keeps only one of two columns with the same name.' });
  }

  const emptyRow = new Uint8Array(nRows);
  const emptyRows = [];
  for (let i = 0; i < nRows; i++) {
    let all = true;
    for (let j = 0; j < nCols && all; j++) if (!profiles[j].miss[i]) all = false;
    if (all) {
      emptyRow[i] = 1;
      emptyRows.push(i);
    }
  }
  if (emptyRows.length) {
    add({ id: 'empty-rows', severity: 'review', title: `${plural(emptyRows.length, 'empty record')}`,
      body: `Rows ${listRows(emptyRows)} contain no values at all.`, rows: emptyRows, why: 'Empty records inflate counts and response rates.' });
  }

  // --------------------------------------------------------------- duplicates
  const SEP = '\u001f';
  const isExact = new Uint8Array(nRows);
  const exact = [];
  {
    const seen = new Map();
    for (let i = 0; i < nRows; i++) {
      if (emptyRow[i]) continue;
      let key = '';
      for (let j = 0; j < nCols; j++) key += cols[j][i] + SEP;
      const first = seen.get(key);
      if (first === undefined) seen.set(key, i);
      else {
        isExact[i] = 1;
        exact.push([i, first]);
      }
    }
  }
  metrics.exactDuplicates = exact.length;
  if (exact.length) {
    add({ id: 'exact-duplicates', severity: 'fix', title: `${plural(exact.length, 'exact duplicate record')}`,
      body: `Each repeats an earlier row value for value: ${exact.slice(0, 8).map(([i, f]) => `row ${rowNumber(i)} repeats row ${rowNumber(f)}`).join('; ')}${exact.length > 8 ? '; …' : ''}.`,
      rows: exact.map(([i]) => i), why: 'Duplicates are counted twice in every total, mean and percentage.' });
    exact.forEach(([i, f]) => flag(i, 'Exact duplicate', 'fix', null, `Copy of row ${rowNumber(f)}`));
    cleaning.exactRows = exact.map(([i]) => rowNumber(i));
  } else passed.push('No exact duplicate records.');

  if (roles.id != null) {
    const j = roles.id;
    const live = [];
    const noId = [];
    for (let i = 0; i < nRows; i++) {
      if (emptyRow[i] || isExact[i]) continue;
      if (profiles[j].miss[i]) noId.push(i);
      else live.push(i);
    }
    const reused = [...groupBy(live, i => String(cols[j][i]).trim())].filter(([, rows]) => rows.length > 1);
    const reusedRows = reused.flatMap(([, rows]) => rows).sort((a, b) => a - b);
    metrics.reusedIds = reused.length;
    metrics.reusedRows = reusedRows.length;
    metrics.missingIds = noId.length;
    if (reused.length) {
      add({ id: 'reused-ids', severity: 'fix', title: `${plural(reused.length, 'ID')} used by different records`,
        body: `${reused.slice(0, 6).map(([id, rows]) => `${id} appears in rows ${rows.map(rowNumber).join(', ')}`).join('; ')}${reused.length > 6 ? '; …' : ''}. The answers differ, so these are not simple copies.`,
        rows: reusedRows, why: 'Merges with other files by ID will attach the wrong answers to these records.' });
      reused.forEach(([id, rows]) => rows.forEach(i => flag(i, 'Reused ID', 'fix', j, `ID shared by rows ${rows.map(rowNumber).join(', ')}`)));
    } else passed.push(`Every value of ${names[j]} is unique.`);
    if (noId.length) {
      add({ id: 'missing-ids', severity: 'fix', title: `${plural(noId.length, 'record')} without an ID`, body: `Rows ${listRows(noId)} have no value in ${names[j]}.`, rows: noId,
        why: 'Records without an ID cannot be traced back or merged.' });
      noId.forEach(i => flag(i, 'Missing ID', 'fix', j, 'No ID'));
    }
    const seen = new Map();
    const same = [];
    for (const i of live.concat(noId).sort((a, b) => a - b)) {
      let key = '';
      for (let c = 0; c < nCols; c++) if (c !== j) key += cols[c][i] + SEP;
      const first = seen.get(key);
      if (first === undefined) seen.set(key, i);
      else same.push([i, first]);
    }
    metrics.sameAnswers = same.length;
    if (same.length) {
      add({ id: 'same-answers', severity: 'review', title: `${plural(same.length, 'record')} repeat another record under a new ID`,
        body: `${same.slice(0, 8).map(([i, f]) => `row ${rowNumber(i)} matches row ${rowNumber(f)}`).join('; ')}${same.length > 8 ? '; …' : ''}. Every answer is identical; only ${names[j]} differs.`,
        rows: same.map(([i]) => i), why: 'Usually a form submitted twice. Rarely, a sign of copied interviews.' });
      same.forEach(([i, f]) => flag(i, 'Same answers, new ID', 'review', j, `Same answers as row ${rowNumber(f)}`));
    } else passed.push('No record repeats another under a different ID.');
  } else skipped.push('Duplicate IDs: no ID column was detected. Choose one under Detected columns.');

  // --------------------------------------------------- numbers stored as codes
  const analysisNumeric = nonRole.filter(j => profiles[j].type === 'numeric');
  const clean = new Map();
  const codeTable = [];
  metrics.codes = {};
  for (const j of analysisNumeric) {
    const { nums } = profiles[j];
    const counts = new Map();
    const rest = [];
    for (let i = 0; i < nRows; i++) {
      const x = nums[i];
      if (Number.isNaN(x)) continue;
      if (CODES.has(x)) counts.set(x, (counts.get(x) || 0) + 1);
      else rest.push(x);
    }
    const c = Float64Array.from(nums);
    if (counts.size && rest.length >= 10) {
      const s = sortedCopy(rest);
      const q1 = quantileSorted(s, 0.25);
      const q3 = quantileSorted(s, 0.75);
      const lo = q1 - RULES.codeFence * (q3 - q1);
      const hi = q3 + RULES.codeFence * (q3 - q1);
      // A code must be far outside the other values, or negative where nothing else is.
      const codes = [...counts]
        .filter(([code, k]) => k >= RULES.codeMinCount && (code < lo || code > hi || (code < 0 && s[0] >= 0)))
        .sort((a, b) => a[0] - b[0]);
      if (codes.length) {
        const before = mean([...nums].filter(x => !Number.isNaN(x)));
        const codeSet = new Set(codes.map(([code]) => code));
        for (let i = 0; i < nRows; i++) {
          if (codeSet.has(nums[i])) {
            c[i] = NaN;
            flag(i, 'Missing-value code', 'fix', j, `${formatNumber(nums[i])} looks like a code for a missing answer`);
          }
        }
        const after = mean([...c].filter(x => !Number.isNaN(x)));
        metrics.codes[names[j]] = Object.fromEntries(codes.map(([code, k]) => [String(code), k]));
        for (const [code, k] of codes) {
          codeTable.push([names[j], formatNumber(code), fmtInt.format(k), formatNumber(before), formatNumber(after)]);
          cleaning.codes.push({ column: names[j], code, count: k });
        }
      }
    }
    clean.set(j, c);
  }
  if (codeTable.length) {
    const cells = cleaning.codes.reduce((s, c) => s + c.count, 0);
    add({ id: 'codes', severity: 'fix', title: `Missing-value codes stored as numbers in ${plural(new Set(codeTable.map(r => r[0])).size, 'column')}`,
      body: `${plural(cells, 'value')} look like codes for "don't know" or "refused" rather than real answers: each repeats, and lies far outside the rest of its column or is negative where no other value is. They are left out of every other check here.`,
      table: { head: ['Column', 'Code', 'Times', 'Mean with codes', 'Mean without'], rows: codeTable },
      why: 'Codes analysed as real numbers distort means, totals and models.' });
  } else passed.push('No missing-value codes such as −99 or 999 stored as numbers.');

  // ------------------------------------------------- text in numeric columns
  const textTable = [];
  const textRows = [];
  metrics.textInNumeric = {};
  for (let j = 0; j < nCols; j++) {
    const p = profiles[j];
    if (p.type !== 'numeric') continue;
    const bad = [];
    for (let i = 0; i < nRows; i++) if (!p.miss[i] && Number.isNaN(p.nums[i])) bad.push(i);
    if (!bad.length) continue;
    metrics.textInNumeric[names[j]] = bad.length;
    const examples = [...new Set(bad.map(i => String(cols[j][i]).trim()))].slice(0, 4).map(v => `"${v}"`).join(', ');
    textTable.push([names[j], fmtInt.format(bad.length), examples, listRows(bad, 8)]);
    textRows.push(...bad);
    bad.forEach(i => flag(i, 'Text in a numeric column', 'fix', j, 'Not a number'));
  }
  if (textTable.length) {
    add({ id: 'text-in-numeric', severity: 'fix', title: `Text in ${plural(textTable.length, 'numeric column')}`,
      body: 'These columns are otherwise numbers, but some entries are words or numbers with units.',
      table: { head: ['Column', 'Entries', 'Examples', 'Rows'], rows: textTable },
      rows: [...new Set(textRows)].sort((a, b) => a - b),
      why: 'Most software turns these entries into blanks without warning, or reads the whole column as text.' });
  } else passed.push('Numeric columns contain only numbers.');

  // --------------------------------------------------------- spelling variants
  const spellingTable = [];
  metrics.spelling = {};
  for (let j = 0; j < nCols; j++) {
    const p = profiles[j];
    if (p.type !== 'categorical') continue;
    const groups = new Map();
    for (let i = 0; i < nRows; i++) {
      if (p.miss[i]) continue;
      const raw = String(cols[j][i]);
      const key = raw.trim().toLowerCase().replace(/\s+/g, ' ');
      if (!groups.has(key)) groups.set(key, new Map());
      const g = groups.get(key);
      const entry = g.get(raw) || { count: 0, first: i };
      entry.count++;
      g.set(raw, entry);
    }
    const map = {};
    let changed = 0;
    for (const variants of groups.values()) {
      if (variants.size < 2) continue;
      const ranked = [...variants].sort((a, b) => b[1].count - a[1].count || a[1].first - b[1].first);
      const canonical = ranked[0][0];
      for (const [raw, { count }] of ranked.slice(1)) {
        map[raw] = canonical;
        changed += count;
      }
      spellingTable.push([names[j], ranked.map(([raw, { count }]) => `"${raw}" × ${count}`).join(', '), `"${canonical}"`]);
    }
    if (changed) {
      metrics.spelling[names[j]] = changed;
      cleaning.spelling.push({ column: names[j], map, cells: changed });
      for (let i = 0; i < nRows; i++) {
        if (!p.miss[i] && Object.prototype.hasOwnProperty.call(map, String(cols[j][i]))) {
          flag(i, 'Spelling variant', 'review', j, `Write as "${map[String(cols[j][i])]}"`);
        }
      }
    }
  }
  if (spellingTable.length) {
    const cells = cleaning.spelling.reduce((s, c) => s + c.cells, 0);
    add({ id: 'spelling', severity: 'review', title: `${plural(cells, 'answer')} spelled differently from the usual form`,
      body: 'The same category is written with different capitals or spaces.',
      table: { head: ['Column', 'Variants found', 'Suggested form'], rows: spellingTable },
      why: 'Cross-tabulations split one category into several.' });
  } else passed.push('Categories are spelled consistently.');

  // ------------------------------------------------------------- durations
  let minutes = null;
  if (roles.start != null && roles.end != null) {
    minutes = new Float64Array(nRows).fill(NaN);
    for (let i = 0; i < nRows; i++) {
      const t0 = toTime(cols[roles.start][i]);
      const t1 = toTime(cols[roles.end][i]);
      if (Number.isFinite(t0) && Number.isFinite(t1)) minutes[i] = (t1 - t0) / 60000;
    }
    metrics.durationSource = 'start and end times';
  } else if (roles.duration != null) {
    const p = profiles[roles.duration];
    const positive = [...p.nums].filter(x => x > 0);
    const seconds = /sec/.test(p.key) || (positive.length && median(positive) > 300);
    minutes = Float64Array.from(p.nums, x => (seconds ? x / 60 : x));
    metrics.durationSource = `${names[roles.duration]} (${seconds ? 'seconds' : 'minutes'})`;
  }
  let medianMinutes = NaN;
  if (minutes) {
    const positive = [...minutes].filter(x => x > 0);
    medianMinutes = positive.length ? median(positive) : NaN;
    const negative = [];
    const short = [];
    const long = [];
    const longCut = Math.max(RULES.longFactor * medianMinutes, RULES.longMinutes);
    for (let i = 0; i < nRows; i++) {
      const d = minutes[i];
      if (Number.isNaN(d)) continue;
      if (d <= 0) negative.push(i);
      else if (d < medianMinutes * RULES.shortShare) short.push(i);
      else if (d > longCut) long.push(i);
    }
    const sorted = sortedCopy(positive);
    metrics.duration = { median: medianMinutes, q1: quantileSorted(sorted, 0.25), q3: quantileSorted(sorted, 0.75), n: positive.length,
      negative: negative.length, short: short.length, long: long.length, source: metrics.durationSource };
    if (negative.length) {
      add({ id: 'duration-negative', severity: 'fix', title: `${plural(negative.length, 'interview')} ending before ${negative.length === 1 ? 'it starts' : 'they start'}`,
        body: `Rows ${listRows(negative)} have an end time at or before the start time.`, rows: negative,
        why: 'Usually a device clock problem; the times for these records cannot be trusted.' });
      negative.forEach(i => flag(i, 'Ends before it starts', 'fix', roles.end ?? roles.duration, `${formatNumber(minutes[i], 1)} minutes`));
    }
    if (short.length) {
      add({ id: 'duration-short', severity: 'review', title: `${plural(short.length, 'interview')} shorter than a third of the median`,
        body: `The median interview took ${formatNumber(medianMinutes, 1)} minutes; these took under ${formatNumber(medianMinutes * RULES.shortShare, 1)}. Rows ${listRows(short)}.`,
        rows: short, why: 'Very fast interviews often mean skipped questions, guessed answers or interviews that did not happen.' });
      short.forEach(i => flag(i, 'Very short interview', 'review', roles.end ?? roles.duration, `${formatNumber(minutes[i], 1)} minutes`));
    }
    if (long.length) {
      add({ id: 'duration-long', severity: 'review', title: `${plural(long.length, 'interview')} lasting over ${formatNumber(longCut, 0)} minutes`,
        body: `Rows ${listRows(long)}. The form was probably left open or resumed later.`, rows: long,
        why: 'Long gaps make the recorded length meaningless and can hide answers entered after the visit.' });
      long.forEach(i => flag(i, 'Very long interview', 'review', roles.end ?? roles.duration, `${formatNumber(minutes[i], 0)} minutes`));
    }
    if (!negative.length && !short.length && !long.length) passed.push('Interview lengths look plausible.');
  } else skipped.push('Interview length: no start and end times or length column was detected.');

  // --------------------------------------------------------- batteries
  const prefixes = new Map();
  for (const j of analysisNumeric) {
    const m = /^(.*\D)(\d+)$/.exec(names[j]);
    if (!m) continue;
    const values = [...clean.get(j)].filter(x => !Number.isNaN(x));
    if (!values.length || !values.every(Number.isInteger) || new Set(values).size > RULES.batteryLevels) continue;
    if (!prefixes.has(m[1])) prefixes.set(m[1], []);
    prefixes.get(m[1]).push(j);
  }
  const batteries = [];
  for (const [prefix, members] of prefixes) {
    if (members.length < RULES.batteryItems) continue;
    let lo = Infinity;
    let hi = -Infinity;
    for (const j of members) for (const x of clean.get(j)) if (!Number.isNaN(x)) { lo = Math.min(lo, x); hi = Math.max(hi, x); }
    if (hi - lo <= RULES.batteryLevels - 1) batteries.push({ prefix, cols: members, label: `${names[members[0]]}–${names[members[members.length - 1]]}` });
  }
  const straightAny = new Uint8Array(nRows);
  const eligible = new Uint8Array(nRows);
  metrics.batteries = {};
  for (const b of batteries) {
    let complete = 0;
    const rows = [];
    for (let i = 0; i < nRows; i++) {
      let first = NaN;
      let ok = true;
      let same = true;
      for (const j of b.cols) {
        const x = clean.get(j)[i];
        if (Number.isNaN(x)) { ok = false; break; }
        if (Number.isNaN(first)) first = x;
        else if (x !== first) same = false;
      }
      if (!ok) continue;
      complete++;
      eligible[i] = 1;
      if (same) { rows.push(i); straightAny[i] = 1; }
    }
    b.complete = complete;
    b.rows = rows;
    metrics.batteries[b.prefix] = { items: b.cols.length, complete, straight: rows.length };
    if (rows.length) {
      add({ id: 'straightlining', severity: 'review', title: `${plural(rows.length, 'respondent')} gave the same answer to all ${b.cols.length} items in ${b.label}`,
        body: `${formatPercent(rows.length / complete)} of the ${fmtInt.format(complete)} complete answers to this question set are a straight line. Rows ${listRows(rows)}.`,
        rows, why: 'Identical answers across a battery often mean the questions were not read out, or the respondent stopped engaging.' });
      rows.forEach(i => flag(i, 'Straightlining', 'review', b.cols[0], `Same answer to all items in ${b.label}`));
    } else passed.push(`No straightlining in ${b.label}.`);
  }

  // ------------------------------------------------------------------- GPS
  const clustered = new Uint8Array(nRows);
  const gpsValid = new Uint8Array(nRows);
  if (roles.lat != null && roles.lon != null) {
    const la = profiles[roles.lat].nums;
    const lo = profiles[roles.lon].nums;
    const invalid = [];
    const zero = [];
    const points = new Map();
    for (let i = 0; i < nRows; i++) {
      const a = la[i];
      const b = lo[i];
      if (Number.isNaN(a) || Number.isNaN(b)) continue;
      if (Math.abs(a) > 90 || Math.abs(b) > 180) invalid.push(i);
      else if (a === 0 && b === 0) zero.push(i);
      else {
        gpsValid[i] = 1;
        const key = `${a},${b}`;
        if (!points.has(key)) points.set(key, []);
        points.get(key).push(i);
      }
    }
    const clusters = [...points.values()].filter(rows => rows.length >= RULES.gpsCluster);
    for (const rows of clusters) for (const i of rows) clustered[i] = 1;
    const clusteredRows = clusters.flat().sort((a, b) => a - b);
    metrics.gps = { invalid: invalid.length, zero: zero.length, clustered: clusteredRows.length, clusters: clusters.length };
    const bad = invalid.concat(zero).sort((a, b) => a - b);
    if (bad.length) {
      add({ id: 'gps-invalid', severity: 'fix', title: `${plural(bad.length, 'impossible GPS point')}`,
        body: `${invalid.length ? `${plural(invalid.length, 'point')} outside the valid range of latitude or longitude. ` : ''}${zero.length ? `${plural(zero.length, 'point')} at exactly 0, 0, which is what many devices record when they have no fix. ` : ''}Rows ${listRows(bad)}.`,
        rows: bad, why: 'Maps and distance calculations will place these households in the wrong place.' });
      invalid.forEach(i => flag(i, 'GPS out of range', 'fix', roles.lat, `${cols[roles.lat][i]}, ${cols[roles.lon][i]}`));
      zero.forEach(i => flag(i, 'GPS at 0, 0', 'fix', roles.lat, 'No GPS fix'));
    } else passed.push('GPS points are within valid ranges.');
    if (clusteredRows.length) {
      add({ id: 'gps-cluster', severity: 'review', title: `${plural(clusteredRows.length, 'record')} share identical GPS coordinates with at least ${RULES.gpsCluster - 1} others`,
        body: `${plural(clusters.length, 'location')} recorded to the last decimal for ${RULES.gpsCluster} or more interviews. Rows ${listRows(clusteredRows)}.`,
        rows: clusteredRows, why: 'Separate households almost never share exact coordinates. Repeats suggest interviews done from one spot, or copied.' });
      clusteredRows.forEach(i => flag(i, 'Shared GPS point', 'review', roles.lat, `${cols[roles.lat][i]}, ${cols[roles.lon][i]}`));
    } else passed.push('No GPS point is shared by several interviews.');
  } else skipped.push('GPS: no latitude and longitude columns were detected.');

  // ------------------------------------------------------------ interviewers
  const rowMissing = new Float64Array(nRows);
  for (let i = 0; i < nRows; i++) {
    let m = 0;
    for (const j of nonRole) m += profiles[j].miss[i];
    rowMissing[i] = m;
  }
  let interviewers = null;
  if (roles.enumerator != null) {
    const je = roles.enumerator;
    const present = [];
    for (let i = 0; i < nRows; i++) if (!profiles[je].miss[i]) present.push(i);
    const groups = groupBy(present, i => String(cols[je][i]).trim());
    const all = [...Array(nRows).keys()];
    const summarise = rows => {
      const d = minutes ? rows.map(i => minutes[i]).filter(x => x > 0) : [];
      let elig = 0;
      let sl = 0;
      let missCells = 0;
      let gps = 0;
      let shared = 0;
      for (const i of rows) {
        elig += eligible[i];
        sl += straightAny[i];
        missCells += rowMissing[i];
        gps += gpsValid[i];
        shared += clustered[i];
      }
      return {
        n: rows.length,
        medianMinutes: d.length ? median(d) : NaN,
        durations: d.length,
        straightRate: elig ? sl / elig : NaN,
        straight: sl,
        missingRate: nonRole.length ? missCells / (rows.length * nonRole.length) : NaN,
        sharedGpsRate: gps ? shared / gps : NaN,
        sharedGps: shared,
      };
    };
    const overall = summarise(all);
    const rowsOut = [];
    for (const [name, rows] of [...groups].sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }))) {
      const s = summarise(rows);
      const flags = [];
      if (s.durations >= 5 && s.medianMinutes < RULES.fastInterviewer * overall.medianMinutes) flags.push('fast');
      if (s.straight >= 3 && s.straightRate > Math.max(RULES.straightlineFactor * overall.straightRate, overall.straightRate + RULES.straightlineMargin)) flags.push('straightlining');
      if (s.missingRate > overall.missingRate + RULES.missingMargin && s.missingRate > 2 * overall.missingRate) flags.push('missing');
      if (s.sharedGps >= RULES.gpsCluster && s.sharedGpsRate > RULES.gpsShare) flags.push('gps');
      rowsOut.push({ name, ...s, flags });
    }
    interviewers = { column: names[je], overall, rows: rowsOut };
    metrics.interviewers = Object.fromEntries(rowsOut.map(r => [r.name, { n: r.n, medianMinutes: r.medianMinutes, straightRate: r.straightRate, missingRate: r.missingRate, sharedGpsRate: r.sharedGpsRate, flags: r.flags }]));
    const flaggedPeople = rowsOut.filter(r => r.flags.length);
    const words = { fast: 'short interviews', straightlining: 'straightlining', missing: 'skipped questions', gps: 'repeated GPS points' };
    if (flaggedPeople.length) {
      add({ id: 'interviewers', severity: 'review', title: `${plural(flaggedPeople.length, 'interviewer')} ${flaggedPeople.length === 1 ? 'stands' : 'stand'} out from the team`,
        body: flaggedPeople.map(r => `${r.name} (${r.n} interviews): ${r.flags.map(f => words[f]).join(', ')}`).join('. ') + '. See the interviewer table below.',
        why: 'Problems that cluster by interviewer are a fieldwork issue that a supervisor can fix while the survey is still running.' });
    } else passed.push('No interviewer stands out on length, straightlining, skipped questions or GPS.');
  } else skipped.push('Interviewer checks: no interviewer column was detected.');

  // --------------------------------------------------- interviewer effects
  const icc = [];
  metrics.icc = {};
  if (roles.enumerator != null) {
    const je = roles.enumerator;
    for (const j of analysisNumeric) {
      const groups = new Map();
      const values = clean.get(j);
      for (let i = 0; i < nRows; i++) {
        if (profiles[je].miss[i] || Number.isNaN(values[i])) continue;
        const g = String(cols[je][i]).trim();
        if (!groups.has(g)) groups.set(g, []);
        groups.get(g).push(values[i]);
      }
      const r = interviewerIcc([...groups.values()]);
      if (!r) continue;
      icc.push({ column: names[j], ...r });
      metrics.icc[names[j]] = { rho: r.rho, F: r.F, p: r.p, k: r.k, N: r.N };
    }
    icc.sort((a, b) => b.rho - a.rho);
    const strong = icc.filter(r => r.rho >= RULES.iccFlag && r.p < RULES.iccP);
    if (strong.length) {
      add({ id: 'icc', severity: 'review', title: `Answers to ${plural(strong.length, 'question')} cluster by interviewer`,
        body: `For these questions, more than ${formatPercent(RULES.iccFlag, 0)} of the variation in answers lies between interviewers (intraclass correlation), and the difference is unlikely to be chance (F test, p < ${RULES.iccP}). The largest is ${strong[0].column}: ICC ${formatFixed(strong[0].rho, 3)}, which with about ${formatNumber(strong[0].workload, 0)} interviews each shrinks the effective sample from ${fmtInt.format(strong[0].N)} to about ${fmtInt.format(Math.round(strong[0].neff))}. If interviewers worked in different areas, part of this is real difference between areas.`,
        table: { head: ['Question', 'ICC', 'Design effect', 'Effective n', 'p-value'], rows: strong.slice(0, 10).map(r => [r.column, formatFixed(r.rho, 3), formatFixed(r.deff, 2),fmtInt.format(Math.round(r.neff)), r.p < 0.001 ? '< 0.001' : r.p.toFixed(3)]) },
        why: 'Interviewer effects widen confidence intervals and can bias results if some interviewers lead respondents.' });
    } else if (icc.length) passed.push('No question shows a strong interviewer effect.');
  }

  // ----------------------------------------------------------------- outliers
  const batteryCols = new Set(batteries.flatMap(b => b.cols));
  const outlierTable = [];
  const outlierRows = [];
  metrics.outliers = {};
  for (const j of analysisNumeric) {
    if (batteryCols.has(j)) continue;
    const values = clean.get(j);
    const idx = [];
    const xs = [];
    for (let i = 0; i < nRows; i++) if (!Number.isNaN(values[i])) { idx.push(i); xs.push(values[i]); }
    if (xs.length < RULES.outlierMinValues || new Set(xs).size < RULES.outlierMinDistinct) continue;
    let scale = 'raw';
    let x = xs;
    // Choose the scale from the middle three-quarters of the values, so the extremes being
    // tested cannot make a column look long-tailed and hide themselves on the log scale.
    if (minOf(xs) > 0) {
      const raw = octileSkewness(sortedCopy(xs));
      if (raw > RULES.logSkew) {
        const logs = xs.map(Math.log);
        if (Math.abs(octileSkewness(sortedCopy(logs))) < raw) { scale = 'log'; x = logs; }
      }
    }
    const med = median(x);
    const dev = x.map(v => Math.abs(v - med));
    const mad = median(dev);
    let z;
    if (mad > 0) z = x.map(v => (0.6745 * (v - med)) / mad);
    else {
      const meanAd = mean(dev);
      if (!(meanAd > 0)) continue;
      z = x.map(v => (v - med) / (1.253314 * meanAd));
    }
    const hits = [];
    for (let k = 0; k < x.length; k++) if (Math.abs(z[k]) > RULES.outlierZ) hits.push(k);
    metrics.outliers[names[j]] = { scale, count: hits.length, rows: hits.map(k => rowNumber(idx[k])) };
    if (!hits.length) continue;
    const typical = sortedCopy(xs);
    const examples = hits.slice().sort((a, b) => Math.abs(z[b]) - Math.abs(z[a])).slice(0, 4).map(k => `${formatNumber(xs[k])} (row ${rowNumber(idx[k])})`).join(', ');
    outlierTable.push([names[j], fmtInt.format(hits.length), `${formatNumber(quantileSorted(typical, 0.25))} to ${formatNumber(quantileSorted(typical, 0.75))}`, examples, scale === 'log' ? 'log' : 'as recorded']);
    hits.forEach(k => outlierRows.push(idx[k]));
    hits.forEach(k => flag(idx[k], 'Unusual value', 'review', j,`Modified z-score ${formatNumber(z[k], 1)}${scale === 'log' ? ' on the log scale' : ''}`));
  }
  if (outlierTable.length) {
    const total = outlierTable.reduce((s, r) => s + Number(r[1].replace(/,/g, '')), 0);
    add({ id: 'outliers', severity: 'review', title: `${plural(total, 'unusual value')} in ${plural(outlierTable.length, 'column')}`,
      body: `Values with a modified z-score beyond ${RULES.outlierZ}, a robust rule based on the median that extreme values cannot mask. Long-tailed columns such as income are checked on the log scale; that choice is made from the middle three-quarters of the values, so the extremes cannot influence it.`,
      table: { head: ['Column', 'Values', 'Middle half', 'Most extreme', 'Scale'], rows: outlierTable },
      rows: [...new Set(outlierRows)].sort((a, b) => a - b),
      why: 'Typing errors such as an extra zero can dominate means and regression results. Some unusual values are real: confirm before changing them.' });
  } else passed.push('No unusual numeric values.');

  // ------------------------------------------------------------------ weights
  let weights = null;
  if (roles.weight != null) {
    const p = profiles[roles.weight];
    const invalid = [];
    const w = [];
    for (let i = 0; i < nRows; i++) {
      const x = p.nums[i];
      if (Number.isNaN(x) || x <= 0) invalid.push(i);
      else w.push(x);
    }
    if (w.length) {
      let sum = 0;
      let sumSq = 0;
      for (const x of w) { sum += x; sumSq += x * x; }
      const neff = (sum * sum) / sumSq;
      weights = { column: names[roles.weight], n: w.length, neff, deff: w.length / neff, ratio: maxOf(w) / minOf(w), invalid: invalid.length };
    }
    metrics.weights = weights ? { invalid: invalid.length, neff: weights.neff, deff: weights.deff, ratio: weights.ratio } : { invalid: invalid.length };
    if (invalid.length) {
      add({ id: 'weights-invalid', severity: 'fix', title: `${plural(invalid.length, 'record')} with a missing, zero or negative weight`,
        body: `Rows ${listRows(invalid)} in ${names[roles.weight]}.`, rows: invalid, why: 'Weighted estimates silently drop these records.' });
      invalid.forEach(i => flag(i, 'Invalid weight', 'fix', roles.weight, 'Weight must be a positive number'));
    } else passed.push('Every record has a positive weight.');
  }

  // ------------------------------------------------------------- missingness
  metrics.missingShare = {};
  const highMissing = [];
  const emptyCols = [];
  profiles.forEach((p, j) => {
    const share = p.missing / nRows;
    metrics.missingShare[names[j]] = share;
    if (share === 1) emptyCols.push(names[j]);
    else if (share >= RULES.highMissing) highMissing.push([names[j], formatPercent(share), fmtInt.format(p.missing)]);
  });
  if (highMissing.length) {
    add({ id: 'high-missing', severity: 'review', title: `${plural(highMissing.length, 'column')} at least ${formatPercent(RULES.highMissing, 0)} empty`,
      body: 'Check that the gaps match the questionnaire\'s skip rules. Unplanned gaps mean answers were lost or never asked.',
      table: { head: ['Column', 'Empty', 'Records'], rows: highMissing.sort((a, b) => parseFloat(b[1]) - parseFloat(a[1])) },
      why: 'Analyses that drop incomplete records can become biased when gaps are not random.' });
  } else passed.push(`No column is ${formatPercent(RULES.highMissing, 0)} or more empty.`);
  if (emptyCols.length) {
    add({ id: 'empty-columns', severity: 'review', title: `${plural(emptyCols.length, 'empty column')}`, body: `${emptyCols.join(', ')} ${emptyCols.length === 1 ? 'has' : 'have'} no values at all.`,
      why: 'Usually a question that was never shown because of a form error.' });
  }
  const mostlyEmpty = [];
  if (nonRole.length) {
    for (let i = 0; i < nRows; i++) if (!emptyRow[i] && rowMissing[i] / nonRole.length > RULES.mostlyEmpty) mostlyEmpty.push(i);
  }
  metrics.mostlyEmptyRows = mostlyEmpty.length;
  if (mostlyEmpty.length) {
    add({ id: 'mostly-empty-rows', severity: 'review', title: `${plural(mostlyEmpty.length, 'record')} more than half empty`,
      body: `Rows ${listRows(mostlyEmpty)}. These may be break-offs or forms saved before the interview finished.`, rows: mostlyEmpty,
      why: 'Partial interviews need a rule: keep, drop or follow up.' });
    mostlyEmpty.forEach(i => flag(i, 'Mostly empty record', 'review', null, `${formatPercent(rowMissing[i] / nonRole.length, 0)} of answers missing`));
  }

  const constant = profiles.filter(p => p.type !== 'empty' && p.distinct === 1).map(p => p.name);
  metrics.constant = constant;
  if (constant.length) {
    add({ id: 'constant', severity: 'info', title: `${plural(constant.length, 'column')} with the same value in every record`,
      body: `${constant.join(', ')}. Fine for a form version or a fixed setting; for a question it usually means a skip or export problem.`,
      why: 'Columns with no variation carry no information for analysis.' });
  }

  const now = options.now ?? Date.now();
  const future = [];
  profiles.forEach((p, j) => {
    if (p.type !== 'datetime') return;
    for (let i = 0; i < nRows; i++) if (!p.miss[i] && toTime(cols[j][i]) > now + 86400000) future.push([i, j]);
  });
  metrics.futureDates = future.length;
  if (future.length) {
    add({ id: 'future-dates', severity: 'review', title: `${plural(future.length, 'date')} in the future`, body: `Rows ${listRows(future.map(([i]) => i))}.`,
      rows: future.map(([i]) => i), why: 'Usually a device with the wrong date or a typing error.' });
    future.forEach(([i, j]) => flag(i, 'Date in the future', 'review', j, 'Later than today'));
  }

  // ------------------------------------------------------- column summaries
  const columns = profiles.map((p, j) => {
    const summary = { name: p.name, type: p.type, missing: p.missing, missingShare: p.missing / nRows, distinct: p.distinct, role: ROLE_KEYS.find(k => roles[k] === j) || null };
    if (p.type === 'numeric') {
      const values = [...(clean.get(j) || p.nums)].filter(x => !Number.isNaN(x));
      if (values.length) {
        const s = sortedCopy(values);
        Object.assign(summary, { n: values.length, mean: mean(values), sd: sampleSd(values), min: s[0], q1: quantileSorted(s, 0.25), median: quantileSorted(s, 0.5), q3: quantileSorted(s, 0.75), max: s[s.length - 1] });
        summary.histogram = histogram(s);
      }
    } else if (p.type === 'categorical' || p.type === 'text') {
      summary.top = [...p.counts].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([value, count]) => ({ value, count }));
    } else if (p.type === 'datetime') {
      const ts = [];
      for (let i = 0; i < nRows; i++) if (!p.miss[i]) { const t = toTime(cols[j][i]); if (Number.isFinite(t)) ts.push(t); }
      if (ts.length) { summary.first = minOf(ts); summary.last = maxOf(ts); }
    }
    return summary;
  });

  const order = { fix: 0, review: 1, info: 2 };
  findings.sort((a, b) => order[a.severity] - order[b.severity]);
  flagged.sort((a, b) => a.row - b.row);
  let missingCells = 0;
  for (const p of profiles) missingCells += p.missing;
  return {
    names,
    roles,
    profiles: profiles.map(({ nums, miss, counts, ...rest }) => rest),
    columns,
    findings,
    passed,
    skipped,
    flagged,
    metrics,
    cleaning,
    interviewers,
    icc,
    batteries: batteries.map(b => ({ label: b.label, prefix: b.prefix, items: b.cols.length, complete: b.complete, straight: b.rows.length })),
    weights,
    duration: metrics.duration || null,
    completeness: 1 - missingCells / (nRows * nCols),
    counts: {
      fix: findings.filter(f => f.severity === 'fix').length,
      review: findings.filter(f => f.severity === 'review').length,
      info: findings.filter(f => f.severity === 'info').length,
      passed: passed.length,
    },
  };
}

/** Counts in equal bins across the 1st to 99th percentile of sorted values. */
export function histogram(sorted, bins = 24) {
  const lo = quantileSorted(sorted, 0.01);
  const hi = quantileSorted(sorted, 0.99);
  const distinct = new Set(sorted).size;
  if (distinct <= 12) {
    const counts = new Map();
    for (const x of sorted) counts.set(x, (counts.get(x) || 0) + 1);
    return { discrete: true, bars: [...counts].sort((a, b) => a[0] - b[0]).map(([x, count]) => ({ from: x, to: x, count })) };
  }
  if (!(hi > lo)) return { discrete: true, bars: [{ from: lo, to: hi, count: sorted.length }] };
  const width = (hi - lo) / bins;
  const bars = Array.from({ length: bins }, (_, b) => ({ from: lo + b * width, to: lo + (b + 1) * width, count: 0 }));
  let below = 0;
  let above = 0;
  for (const x of sorted) {
    if (x < lo) below++;
    else if (x > hi) above++;
    else bars[Math.min(bins - 1, Math.floor((x - lo) / width))].count++;
  }
  return { discrete: false, bars, below, above };
}
