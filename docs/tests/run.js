/* Survey Data Check: browser test suite. Open tests/index.html over HTTP. */
import { parseDelimited, buildTable, detectDelimiter } from '../assets/parse.js';
import { readXlsx, isDateFormat, serialToIso } from '../assets/xlsx.js';
import { analyze, toTime, toNumber } from '../assets/engine.js';
import { quantileSorted, sortedCopy, octileSkewness, fSurvival, binomialTail } from '../assets/stats.js';
import { pythonScript, flaggedCsv } from '../assets/cleaning.js';
import { SAMPLE_CSV } from '../assets/sample-data.js';
import { REFERENCE } from './reference.js';
import { PLANTED } from './planted.js';

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok, detail: ok ? '' : detail });
}
const close = (a, b, rel = 1e-9) => {
  if (a == null || b == null || Number.isNaN(a) || Number.isNaN(b)) return (a == null || Number.isNaN(a)) && (b == null || Number.isNaN(b));
  return Math.abs(a - b) <= rel * Math.max(1, Math.abs(a), Math.abs(b));
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const sortKeys = o => Object.fromEntries(Object.keys(o).sort().map(k => [k, o[k]]));

function parserTests() {
  const rows = text => parseDelimited(text).rows;
  check('CSV: quoted comma', same(rows('a,b\n"x, y",2'), [['a', 'b'], ['x, y', '2']]));
  check('CSV: escaped quotes', same(rows('a,b\n"he said ""hi""",1\n'), [['a', 'b'], ['he said "hi"', '1']]));
  check('CSV: line break inside quotes', same(rows('a,b\n"line 1\nline 2",3\n'), [['a', 'b'], ['line 1\nline 2', '3']]));
  check('CSV: CRLF line endings', same(rows('a,b\r\n1,2\r\n'), [['a', 'b'], ['1', '2']]));
  check('CSV: byte-order mark removed', same(rows('\ufeffa,b\n1,2'), [['a', 'b'], ['1', '2']]));
  check('CSV: blank lines skipped', same(rows('a,b\n\n1,2\n\n'), [['a', 'b'], ['1', '2']]));
  check('CSV: trailing delimiter keeps an empty field', same(rows('a,b,\n1,2,\n'), [['a', 'b', ''], ['1', '2', '']]));
  check('Delimiter: semicolon with decimal commas', detectDelimiter('a;b;c\n1,5;2,5;x\n3,1;4;y\n') === ';');
  check('Delimiter: tab', detectDelimiter('a\tb\tc\n1\t2\t3\n') === '\t');
  check('Delimiter: comma inside quotes ignored', detectDelimiter('a;b\n"1,2,3";4\n') === ';');
  const t = buildTable(rows('id,,id\n1,2,3\n4\n5,6,7,8\n9,10,11,\n'));
  check('Table: empty and repeated column names', same(t.names, ['id', 'column_2', 'id_2']) && same(t.emptyHeaders, [1]) && same(t.duplicateHeaders, ['id']));
  check('Table: ragged rows found, trailing empty field tolerated', same(t.ragged, [1, 2]), JSON.stringify(t.ragged));
  check('Number: decimal comma only when asked', Number.isNaN(toNumber('1,5')) && toNumber('1,5', true) === 1.5 && toNumber(' -2.5e3 ') === -2500);
  check('Time: offset converted to UTC', toTime('2026-03-02T09:00:00+03:00') === Date.UTC(2026, 2, 2, 6) && toTime('2026-03-02 09:00') === Date.UTC(2026, 2, 2, 9));
  check('Time: impossible date rejected', Number.isNaN(toTime('2026-02-30')) && Number.isNaN(toTime('02/03/2026')));
}

function statsTests() {
  const ref = REFERENCE.quantiles;
  const sorted = sortedCopy(ref.values);
  check('Stats: type 7 quantiles match numpy', close(quantileSorted(sorted, 0.25), ref.q25) && close(quantileSorted(sorted, 0.9), ref.q90));
  check('Stats: octile skewness matches numpy', close(octileSkewness(sorted), ref.octile));
  for (const [f, d1, d2, p] of REFERENCE.fSurvival) {
    const got = fSurvival(f, d1, d2);
    check(`Stats: F upper tail (${f}; ${d1}, ${d2}) matches scipy`, close(got, p, 1e-8) || Math.abs(got - p) < 1e-14, `got ${got}, scipy ${p}`);
  }
  for (const [x, n, p, tail] of REFERENCE.binomialTail) {
    const got = binomialTail(x, n, p);
    check(`Stats: binomial upper tail P(X ≥ ${x}; ${n}, ${p}) matches scipy`, close(got, tail, 1e-8) || Math.abs(got - tail) < 1e-14, `got ${got}, scipy ${tail}`);
  }
  check('Excel: date formats recognised', isDateFormat(14) && isDateFormat(164, 'yyyy\\-mm\\-dd"T"hh:mm') && !isDateFormat(164, '#,##0.00') && !isDateFormat(0, 'General') && !isDateFormat(165, '0.0 "kg"'));
  check('Excel: serial dates converted', serialToIso(46083) === '2026-03-02' && serialToIso(46083.375) === '2026-03-02T09:00:00' && serialToIso(44621, true) === '2026-03-02');
}

async function xlsxTests() {
  const buffer = await fetch('fixtures/sample.xlsx').then(r => r.arrayBuffer());
  const book = await readXlsx(buffer);
  const csv = parseDelimited(SAMPLE_CSV).rows.slice(0, 41).map((r, k) => r.concat(k === 0 ? 'consented' : 'TRUE'));
  check('Excel: sheet name read', book.sheet === 'Interviews' && book.sheets === 1, book.sheet);
  const mismatches = [];
  csv.forEach((row, r) => row.forEach((v, c) => { if (book.rows[r]?.[c] !== v) mismatches.push(`row ${r + 1} col ${c + 1}: ${JSON.stringify(book.rows[r]?.[c])} vs ${JSON.stringify(v)}`); }));
  check('Excel: 41 rows × 25 columns identical to the CSV (shared and inline strings, numbers, dates, booleans)', book.rows.length === 41 && !mismatches.length, mismatches.slice(0, 5).join('\n'));
}

function engineTests() {
  const parsed = parseDelimited(SAMPLE_CSV);
  const table = buildTable(parsed.rows, { format: 'CSV', delimiter: parsed.delimiter });
  const report = analyze(table, { now: Date.UTC(2026, 11, 26) });
  const m = report.metrics;
  const R = REFERENCE;
  const name = j => (j == null ? null : report.names[j]);
  check('Roles detected from column names', same(
    { id: name(report.roles.id), enumerator: name(report.roles.enumerator), area: name(report.roles.area), start: name(report.roles.start), end: name(report.roles.end), duration: name(report.roles.duration), weight: name(report.roles.weight), lat: name(report.roles.lat), lon: name(report.roles.lon) },
    { id: 'submission_id', enumerator: 'enumerator', area: 'region', start: 'start_time', end: 'end_time', duration: null, weight: 'weight', lat: 'latitude', lon: 'longitude' }));
  check('Size matches', m.rows === R.rows && m.cols === R.cols);
  check('Column types match pandas', same(Object.fromEntries(report.profiles.map(p => [p.name, p.type])), R.types));
  for (const key of ['exactDuplicates', 'sameAnswers', 'reusedIds', 'reusedRows', 'missingIds', 'mostlyEmptyRows']) {
    check(`Count ${key} matches`, m[key] === R[key], `${m[key]} vs ${R[key]}`);
  }
  for (const key of ['codes', 'textInNumeric', 'spelling', 'batteries', 'gps']) {
    check(`${key} matches`, same(sortKeys(m[key]), sortKeys(R[key])), `${JSON.stringify(m[key])}\nvs ${JSON.stringify(R[key])}`);
  }
  check('Constant columns match', same(m.constant, R.constant));
  const d = m.duration;
  check('Interview length statistics match', ['median', 'q1', 'q3'].every(k => close(d[k], R.duration[k])) && ['n', 'negative', 'short', 'long'].every(k => d[k] === R.duration[k]), JSON.stringify(d));
  check('Weights match (Kish)', m.weights.invalid === R.weights.invalid && ['neff', 'deff', 'ratio'].every(k => close(m.weights[k], R.weights[k])));
  const missingOk = Object.entries(R.missingShare).every(([c, v]) => close(m.missingShare[c], v));
  check('Missing share per column matches', missingOk);
  const ivBad = [];
  for (const [g, ref] of Object.entries(R.interviewers)) {
    const got = m.interviewers[g];
    if (!got) { ivBad.push(`${g} missing`); continue; }
    if (got.n !== ref.n || !same(got.flags, ref.flags)) ivBad.push(`${g}: n ${got.n}/${ref.n}, flags ${got.flags}/${ref.flags}`);
    for (const k of ['medianMinutes', 'quickRate', 'straightRate', 'missingRate', 'sharedGpsRate']) if (!close(got[k], ref[k])) ivBad.push(`${g} ${k}: ${got[k]} vs ${ref[k]}`);
    if (!same(Object.keys(got.p).sort(), Object.keys(ref.p).sort())) ivBad.push(`${g} tests: ${Object.keys(got.p)} vs ${Object.keys(ref.p)}`);
    for (const [c, pv] of Object.entries(ref.p)) if (!(close(got.p[c], pv, 1e-7) || Math.abs(got.p[c] - pv) < 1e-14)) ivBad.push(`${g} p(${c}): ${got.p[c]} vs ${pv}`);
  }
  check(`Interviewer table matches for ${Object.keys(R.interviewers).length} interviewers`, !ivBad.length && Object.keys(m.interviewers).length === Object.keys(R.interviewers).length, ivBad.join('\n'));
  const iccBad = [];
  for (const [c, ref] of Object.entries(R.icc)) {
    const got = m.icc[c];
    if (!got) { iccBad.push(`${c} missing`); continue; }
    const pClose = (a, b) => close(a, b, 1e-7) || Math.abs(a - b) < 1e-14;
    if (got.k !== ref.k || got.N !== ref.N || !close(got.rho, ref.rho) || !close(got.F, ref.F) || !pClose(got.p, ref.p)) {
      iccBad.push(`${c}: ${JSON.stringify(got)} vs ${JSON.stringify(ref)}`);
    }
    const a = got.adjusted;
    const b = ref.adjusted;
    if (!a || !b || a.d1 !== b.d1 || a.d2 !== b.d2 || !close(a.rho, b.rho) || !close(a.F, b.F) || !pClose(a.p, b.p)) {
      iccBad.push(`${c} within areas: ${JSON.stringify(a)} vs ${JSON.stringify(b)}`);
    }
  }
  check(`Interviewer ICC, F and p, overall and within areas, match scipy for ${Object.keys(R.icc).length} questions`, !iccBad.length && Object.keys(m.icc).length === Object.keys(R.icc).length, iccBad.join('\n'));
  check('Unusual values match (scale, count and rows)', same(sortKeys(m.outliers), sortKeys(R.outliers)), `${JSON.stringify(m.outliers)}\nvs ${JSON.stringify(R.outliers)}`);
  return { table, report };
}

// Regression: the scale is chosen from the middle of the data, so gross errors cannot make a flat
// column look long-tailed and then hide on the log scale. The earlier rule (moment skewness above 1)
// moved this column to the log scale and found 4 of the 15.
function scaleData() {
  let seed = 20261226;
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const rows = [['travel_minutes', 'income']];
  const planted = [];
  for (let i = 0; i < 600; i++) {
    let travel = 5 + Math.floor(rand() * 50); // 5 to 54 minutes, flat
    if (i % 40 === 39) { travel = 190 + Math.floor(rand() * 80); planted.push(i + 2); } // typed with an extra digit
    const u1 = rand() || 1e-12;
    const u2 = rand();
    const income = Math.round(Math.exp(9 + 0.6 * Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2)));
    rows.push([String(travel), String(income)]);
  }
  return { rows, planted };
}

function scaleTests() {
  const { rows, planted } = scaleData();
  const m = analyze(buildTable(rows, { format: 'CSV', delimiter: ',' }), { now: Date.UTC(2026, 11, 26) }).metrics.outliers;
  check(`Scale: ${planted.length} inflated values in a flat column are checked as recorded and all found, with no false alarms`,
    m.travel_minutes?.scale === 'raw' && same(m.travel_minutes.rows, planted), JSON.stringify(m.travel_minutes));
  check('Scale: a log-normal income column is still checked on the log scale', m.income?.scale === 'log', JSON.stringify(m.income));
}

// Interviewer effects within areas. Six regions with two interviewers each; answers differ
// strongly between regions and not at all between interviewers of the same region.
function areaData({ perRegion = 2, regionColumn = true } = {}) {
  let seed = 20261231;
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const normal = () => Math.sqrt(-2 * Math.log(rand() || 1e-12)) * Math.cos(2 * Math.PI * rand());
  const rows = [regionColumn ? ['enumerator', 'district', 'score'] : ['enumerator', 'score']];
  for (let r = 0; r < 6; r++) {
    const shift = 10 * (r - 2.5);
    for (let e = 0; e < perRegion; e++) {
      for (let i = 0; i < 30; i++) {
        const y = (50 + shift + 5 * normal()).toFixed(2);
        rows.push(regionColumn ? [`E${r}${e}`, `D${r}`, y] : [`E${r}${e}`, y]);
      }
    }
  }
  return rows;
}

function areaTests() {
  const run = opts => analyze(buildTable(areaData(opts), { format: 'CSV', delimiter: ',' }), { now: Date.UTC(2026, 11, 26) });
  const nested = run();
  const score = nested.icc.find(r => r.column === 'score');
  check('Areas: district detected as the area column', nested.roles.area === 1 && nested.iccScope === 'area', JSON.stringify(nested.roles));
  check('Areas: regional differences are not counted as an interviewer effect', score.rho > 0.5 && score.adjusted.rho < 0.05 && !nested.findings.some(f => f.id === 'icc'), JSON.stringify(score));
  const own = run({ perRegion: 1 });
  check('Areas: one interviewer per area cannot be separated from the area, and the report says so', own.iccScope === 'single' && own.icc[0].adjusted === null && own.findings.find(f => f.id === 'icc')?.body.includes('cannot be told apart'));
  const none = run({ regionColumn: false });
  check('Areas: without an area column the report warns about areas', none.iccScope === 'none' && none.findings.find(f => f.id === 'icc')?.body.includes('Choose an area column'));
}

function plantedTests({ table, report }) {
  const idCol = table.names.indexOf('submission_id');
  const idAt = row => table.cols[idCol][row - 2];
  const flaggedIds = (checkName, column) => new Set(report.flagged.filter(f => f.check === checkName && (!column || f.column === column)).map(f => idAt(f.row)));
  const covers = (label, ids, checkName, column) => {
    const got = flaggedIds(checkName, column);
    const missed = ids.filter(id => !got.has(id));
    check(`Planted: ${label} (${ids.length}) all found`, !missed.length, `missed ${missed.join(', ')}`);
  };
  const P = PLANTED.ids;
  covers('−99 income codes', P.income_code, 'Missing-value code', 'monthly_income');
  covers('999 distance codes', P.distance_code, 'Missing-value code', 'distance_to_clinic_km');
  covers('income typed with two extra zeros', P.income_typo, 'Unusual value', 'monthly_income');
  covers('age of 210', P.age_typo, 'Unusual value', 'respondent_age');
  covers('distance of 4500 km', P.distance_typo, 'Unusual value', 'distance_to_clinic_km');
  covers('words in household size', P.text_in_numeric, 'Text in a numeric column', 'household_size');
  covers('spelling variants of sex', P.spelling, 'Spelling variant', 'sex');
  covers('end before start', P.end_before_start, 'Ends before it starts');
  covers('forms left open', P.long_interview, 'Very long interview');
  covers('GPS at 0, 0', P.gps_zero, 'GPS at 0, 0');
  covers('latitude out of range', P.gps_out_of_range, 'GPS out of range');
  covers('zero weights', P.weight_zero, 'Invalid weight');
  covers('exact duplicates', P.exact_duplicate, 'Exact duplicate');
  covers('reused IDs', P.reused_id, 'Reused ID');
  const copies = report.flagged.filter(f => f.check === 'Same answers, new ID').map(f => idAt(Number(f.note.match(/row (\d+)/)[1])));
  check(`Planted: forms submitted twice (${P.same_answers_new_id.length}) all found`, same(copies.slice().sort(), P.same_answers_new_id.slice().sort()), copies.join(', '));
  const fast = report.interviewers.rows.find(r => r.name === PLANTED.fast);
  check(`Planted: ${PLANTED.fast} flagged for quick interviews, straightlining and repeated GPS`, same(fast.flags, ['fast', 'straightlining', 'gps']), String(fast.flags));
  check('Planted: no other interviewer flagged', report.interviewers.rows.filter(r => r.flags.length).length === 1);
  const iccFinding = report.findings.find(f => f.id === 'icc');
  check('Planted: interviewer effect on the q5 rating questions flagged, within regions', report.iccScope === 'area' && iccFinding && PLANTED.battery.every(c => iccFinding.table.rows.some(r => r[0] === c)));
}

function outputTests({ report }) {
  const script = pythonScript(report, 'household-survey-sample.csv', ',', new Date(Date.UTC(2026, 11, 26)));
  check('Cleaning script: drops duplicates, blanks codes, fixes spelling',
    script.includes('df = df.drop_duplicates(keep="first")') && script.includes('blank_code("monthly_income", -99)') && script.includes('blank_code("distance_to_clinic_km", 999)') && script.includes('df["sex"] = df["sex"].replace({'));
  check('Cleaning script: judgment calls left as REVIEW comments', (script.match(/# REVIEW:/g) || []).length >= 8);
  const csv = flaggedCsv({ flagged: [{ row: 2, severity: 'fix', check: 'x', column: 'c', value: '=HYPERLINK("a")', note: 'a, b' }, { row: 3, severity: 'fix', check: 'x', column: 'c', value: '-99', note: '' }] });
  check('Flagged rows file: UTF-8 mark, quoting and formula guard', csv.startsWith('\ufeffrow,severity,check,column,value,note\r\n') && csv.includes('"\'=HYPERLINK(""a"")"') && csv.includes(',-99,') && csv.includes('"a, b"'), csv);
  check('Every finding has a title, explanation and reason', report.findings.every(f => f.title && f.body && f.why));
}

async function main() {
  const list = document.getElementById('results');
  try {
    parserTests();
    statsTests();
    await xlsxTests();
    const ctx = engineTests();
    scaleTests();
    areaTests();
    plantedTests(ctx);
    outputTests(ctx);
  } catch (error) {
    check('Test run finished without errors', false, error.stack || String(error));
  }
  for (const r of results) {
    list.append(Object.assign(document.createElement('li'), { className: r.ok ? 'pass' : 'fail', textContent: `${r.ok ? 'PASS' : 'FAIL'}  ${r.name}` }));
    if (r.detail) list.lastChild.append(Object.assign(document.createElement('span'), { className: 'detail', textContent: r.detail }));
  }
  const failed = results.filter(r => !r.ok).length;
  const summary = document.getElementById('summary');
  summary.textContent = failed ? `${failed} of ${results.length} tests failed` : `All ${results.length} tests passed`;
  summary.className = failed ? 'fail' : 'pass';
  document.title = `${failed ? 'FAIL' : 'PASS'} ${results.length - failed}/${results.length} · Survey Data Check tests`;
  // experiments/run_tests.py opens this page with ?report and collects the results.
  if (new URLSearchParams(location.search).has('report')) {
    await fetch('/__done', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ok: !failed, passed: results.length - failed, total: results.length, results }) });
  }
}

main();
