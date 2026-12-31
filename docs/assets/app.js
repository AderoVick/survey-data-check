/* Survey Data Check: page interface. Everything runs on this device. */
import { parseDelimited, buildTable } from './parse.js';
import { readXlsx } from './xlsx.js';
import { analyze, ROLE_KEYS, ROLE_LABELS, RULES, formatNumber, formatFixed, formatPercent } from './engine.js';
import { pythonScript, flaggedCsv } from './cleaning.js';

const $ = (selector, root = document) => root.querySelector(selector);
const MAX_BYTES = 100 * 1024 * 1024;
const state = { table: null, report: null, fileName: '', format: '' };
const SEVERITY = { fix: 'Fix', review: 'Review', info: 'Note' };
const TYPE_LABEL = { numeric: 'Number', categorical: 'Category', text: 'Text', datetime: 'Date/time', empty: 'Empty' };
const int = new Intl.NumberFormat('en-US');

function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c != null && c !== false) el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return el;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
function s(tag, attrs = {}, ...children) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  for (const c of children) el.append(c);
  return el;
}

function icon(name) {
  const paths = {
    fix: 'M12 3 2.5 20h19L12 3Zm0 6v5m0 3v.01',
    review: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 5v5m0 3v.01',
    info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 8v5m0-8v.01',
    pass: 'M5 12.5 10 17l9-10',
  };
  return s('svg', { viewBox: '0 0 24 24', width: '16', height: '16', 'aria-hidden': 'true', class: 'icon' },
    s('path', { d: paths[name], fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
}

function setStatus(message, isError = false) {
  const el = $('#status');
  el.textContent = message;
  el.classList.toggle('error', isError);
}

const pause = () => new Promise(resolve => setTimeout(resolve, 30));

function decodeText(buffer) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder('windows-1252').decode(buffer);
  }
}

async function loadFile(file) {
  if (!file) return;
  if (file.size > MAX_BYTES) {
    setStatus('This file is larger than 100 MB. Split it into parts, or ask for an expert audit.', true);
    return;
  }
  setStatus(`Reading ${file.name}…`);
  await pause();
  try {
    const buffer = await file.arrayBuffer();
    let rows;
    let meta;
    if (/\.xlsx$/i.test(file.name)) {
      const book = await readXlsx(buffer);
      rows = book.rows;
      meta = { format: 'Excel', sheet: book.sheet, sheets: book.sheets };
    } else if (/\.(xls|ods|sav|dta|json)$/i.test(file.name)) {
      throw new Error('This file type is not supported yet. Save it as CSV or .xlsx and try again.');
    } else {
      const parsed = parseDelimited(decodeText(buffer));
      rows = parsed.rows;
      meta = { format: 'CSV', delimiter: parsed.delimiter };
    }
    await run(rows, meta, file.name);
  } catch (error) {
    setStatus(error.message || 'This file could not be read.', true);
  }
}

async function run(rows, meta, fileName) {
  setStatus(`Checking ${int.format(Math.max(0, rows.length - 1))} records…`);
  await pause();
  state.table = buildTable(rows, meta);
  state.fileName = fileName;
  analyseAndRender();
  setStatus('');
  const report = $('#report');
  report.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  $('#reportTitle').focus({ preventScroll: true });
}

function analyseAndRender(roles) {
  const started = performance.now();
  state.report = analyze(state.table, roles ? { roles } : {});
  state.report.elapsed = performance.now() - started;
  render(state.report);
}

async function loadSample() {
  setStatus('Loading the sample survey…');
  const { SAMPLE_CSV, SAMPLE_NAME } = await import('./sample-data.js');
  const parsed = parseDelimited(SAMPLE_CSV);
  await run(parsed.rows, { format: 'CSV', delimiter: parsed.delimiter, sample: true }, SAMPLE_NAME);
}

function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = h('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const stem = name => name.replace(/\.[^.]+$/, '') || 'survey';

// ---------------------------------------------------------------- rendering

function render(report) {
  const root = $('#report');
  root.hidden = false;
  // Sections that do not apply to this file return null; replaceChildren would print "null".
  root.replaceChildren(...[
    renderHeader(report),
    renderRoles(report),
    renderFindings(report),
    renderCta(),
    renderInterviewers(report),
    renderIcc(report),
    renderFacts(report),
    renderColumns(report),
  ].filter(Boolean));
}

function renderHeader(report) {
  const t = state.table;
  const source = t.format === 'Excel'
    ? `Excel, sheet “${t.sheet}”${t.sheets > 1 ? ` (first of ${t.sheets})` : ''}`
    : `CSV, ${{ ',': 'comma', ';': 'semicolon', '\t': 'tab', '|': 'pipe' }[t.delimiter] || 'comma'} separated`;
  const tiles = [
    ['Records', int.format(report.metrics.rows)],
    ['Columns', int.format(report.metrics.cols)],
    ['Cells filled', formatPercent(report.completeness)],
  ];
  const pill = (sev, n, label) => h('span', { class: `pill ${sev}` }, icon(sev === 'passed' ? 'pass' : sev), `${n} ${label}`);
  return h('div', { class: 'report-head' },
    h('p', { class: 'kicker' }, t.sample ? 'Sample report · synthetic data' : 'Data quality report'),
    h('h2', { id: 'reportTitle', tabindex: '-1' }, state.fileName),
    h('p', { class: 'muted' }, `${source} · checked on ${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })} in ${report.elapsed < 1000 ? `${Math.max(1, Math.round(report.elapsed))} ms` : `${formatNumber(report.elapsed / 1000, 1)} s`}, on this device`),
    h('div', { class: 'tiles' }, tiles.map(([label, value]) => h('div', { class: 'tile' }, h('span', { class: 'tile-value' }, value), h('span', { class: 'tile-label' }, label)))),
    h('div', { class: 'pills', role: 'list', 'aria-label': 'Summary of results' },
      h('span', { role: 'listitem' }, pill('fix', report.counts.fix, report.counts.fix === 1 ? 'issue to fix' : 'issues to fix')),
      h('span', { role: 'listitem' }, pill('review', report.counts.review, 'to review')),
      h('span', { role: 'listitem' }, pill('passed', report.counts.passed, report.counts.passed === 1 ? 'check passed' : 'checks passed'))),
    h('div', { class: 'actions' },
      h('button', { class: 'btn', type: 'button', onclick: () => download(`${stem(state.fileName)}_flagged_rows.csv`, flaggedCsv(report), 'text/csv;charset=utf-8') },
        `Download flagged rows (${int.format(report.flagged.length)})`),
      h('button', { class: 'btn ghost', type: 'button', onclick: () => download(`clean_${stem(state.fileName).replace(/[^A-Za-z0-9_]+/g, '_')}.py`, pythonScript(report, state.fileName, state.table.delimiter), 'text/x-python;charset=utf-8') },
        'Download cleaning script (Python)'),
      h('button', { class: 'btn ghost', type: 'button', onclick: printReport }, 'Print or save as PDF'),
      h('button', { class: 'btn ghost', type: 'button', onclick: reset }, 'Check another file')));
}

function renderRoles(report) {
  const options = ['', ...report.names];
  const selects = ROLE_KEYS.map(key => {
    const id = `role-${key}`;
    const select = h('select', { id, onchange: onRoleChange },
      options.map((name, k) => h('option', { value: k === 0 ? '' : String(k - 1), selected: report.roles[key] === k - 1 }, k === 0 ? 'None' : name)));
    select.dataset.role = key;
    return h('div', { class: 'role' }, h('label', { for: id }, ROLE_LABELS[key]), select);
  });
  const found = ROLE_KEYS.filter(k => report.roles[k] != null).length;
  return h('details', { class: 'panel roles', open: found < 4 },
    h('summary', {}, h('span', {}, 'Detected columns'), h('span', { class: 'muted' }, `${found} of ${ROLE_KEYS.length} found from column names. Change them if a guess is wrong.`)),
    h('div', { class: 'role-grid' }, selects),
    report.skipped.length ? h('ul', { class: 'skipped' }, report.skipped.map(t => h('li', {}, t))) : null);
}

function onRoleChange() {
  const roles = {};
  for (const select of document.querySelectorAll('.role select')) roles[select.dataset.role] = select.value === '' ? null : Number(select.value);
  const keep = document.activeElement?.id;
  analyseAndRender(roles);
  if (keep) document.getElementById(keep)?.focus();
}

function renderTable(spec, caption) {
  return h('div', { class: 'table-wrap' },
    h('table', {},
      caption ? h('caption', { class: 'sr-only' }, caption) : null,
      h('thead', {}, h('tr', {}, spec.head.map(c => h('th', { scope: 'col' }, c)))),
      h('tbody', {}, spec.rows.map(r => h('tr', {}, r.map((c, k) => (k === 0 ? h('th', { scope: 'row' }, c) : h('td', {}, c))))))));
}

function renderFindings(report) {
  const section = h('section', { class: 'findings', 'aria-labelledby': 'findingsTitle' }, h('h3', { id: 'findingsTitle' }, 'What needs attention'));
  if (!report.findings.length) section.append(h('p', { class: 'all-clear' }, icon('pass'), 'No problems found by these checks.'));
  report.findings.forEach((f, k) => {
    const details = h('details', { class: `finding ${f.severity}`, open: k < 3 },
      h('summary', {},
        h('span', { class: `badge ${f.severity}` }, icon(f.severity), SEVERITY[f.severity]),
        h('span', { class: 'finding-title' }, f.title)),
      h('div', { class: 'finding-body' },
        h('p', {}, f.body),
        f.table ? renderTable(f.table, f.title) : null,
        h('p', { class: 'why' }, h('strong', {}, 'Why it matters: '), f.why)));
    section.append(details);
  });
  if (report.passed.length) {
    section.append(h('details', { class: 'passed-list' },
      h('summary', {}, h('span', { class: 'badge passed' }, icon('pass'), 'Passed'), h('span', { class: 'finding-title' }, `${report.passed.length} ${report.passed.length === 1 ? 'check' : 'checks'} found nothing`)),
      h('ul', {}, report.passed.map(t => h('li', {}, t)))));
  }
  return section;
}

function renderCta() {
  return h('aside', { class: 'cta-inline', 'aria-label': 'Expert audit' },
    h('div', {},
      h('h3', {}, 'Want this fixed before your analysis?'),
      h('p', {}, 'An expert audit turns this report into a cleaned file, the code that produced it, a callback list for your field team and a short memo you can attach to your report.')),
    h('a', { class: 'btn', href: '#audit' }, 'See the expert audit'));
}

function bar(value, max, flagged) {
  const width = max > 0 && Number.isFinite(value) ? Math.max(2, (value / max) * 100) : 0;
  const fill = h('span', { class: `bar-fill${flagged ? ' flagged' : ''}` });
  fill.style.setProperty('width', `${width}%`);
  return h('span', { class: 'bar', 'aria-hidden': 'true' }, fill);
}

function renderInterviewers(report) {
  const iv = report.interviewers;
  if (!iv) return null;
  const maxMinutes = Math.max(...iv.rows.map(r => (Number.isFinite(r.medianMinutes) ? r.medianMinutes : 0)), 1);
  const hasDuration = Number.isFinite(iv.overall.medianMinutes);
  const hasSl = Number.isFinite(iv.overall.straightRate);
  const hasGps = Number.isFinite(iv.overall.sharedGpsRate);
  const head = ['Interviewer', 'Interviews', hasDuration && 'Median length (min)', hasDuration && 'Quick interviews', hasSl && 'Straightlining', 'Answers missing', hasGps && 'Shared GPS points', 'Stands out for'].filter(Boolean);
  const words = { fast: 'Quick interviews', straightlining: 'Straightlining', missing: 'Skipped questions', gps: 'Repeated GPS' };
  const cell = (text, flagged) => h('td', { class: flagged ? 'flagged' : null }, text);
  const rows = iv.rows.map(r => h('tr', { class: r.flags.length ? 'row-flagged' : null },
    h('th', { scope: 'row' }, r.name),
    h('td', {}, int.format(r.n)),
    hasDuration ? h('td', { class: r.flags.includes('fast') ? 'flagged' : null }, h('span', { class: 'bar-cell' }, bar(r.medianMinutes, maxMinutes, r.flags.includes('fast')), formatNumber(r.medianMinutes, 1))) : null,
    hasDuration ? cell(formatPercent(r.quickRate, 0), r.flags.includes('fast')) : null,
    hasSl ? cell(formatPercent(r.straightRate, 0), r.flags.includes('straightlining')) : null,
    cell(formatPercent(r.missingRate, 1), r.flags.includes('missing')),
    hasGps ? cell(formatPercent(r.sharedGpsRate, 0), r.flags.includes('gps')) : null,
    h('td', {}, r.flags.length ? r.flags.map(f => words[f]).join(', ') : '—')));
  const o = iv.overall;
  const foot = h('tr', { class: 'overall' }, h('th', { scope: 'row' }, 'All interviews'), h('td', {}, int.format(o.n)),
    hasDuration ? h('td', {}, formatNumber(o.medianMinutes, 1)) : null, hasDuration ? h('td', {}, formatPercent(o.quickRate, 0)) : null, hasSl ? h('td', {}, formatPercent(o.straightRate, 0)) : null,
    h('td', {}, formatPercent(o.missingRate, 1)), hasGps ? h('td', {}, formatPercent(o.sharedGpsRate, 0)) : null, h('td', {}, ''));
  return h('section', { class: 'panel', 'aria-labelledby': 'ivTitle' },
    h('h3', { id: 'ivTitle' }, `Interviewers (${iv.column})`),
    h('p', { class: 'muted' }, `Each interviewer is compared with the rest of the team on four rates: quick interviews (under ${formatPercent(RULES.quickInterview, 0)} of the median length), straightlining, missing answers and GPS points shared with ${RULES.gpsCluster - 1} or more other interviews. A rate stands out when at least ${RULES.interviewerMinCount} cases lie behind it, it is ${RULES.interviewerMargin * 100} percentage points above the rest of the team and ${RULES.interviewerRatio === 2 ? 'twice' : `${RULES.interviewerRatio} times`} as high, and chance alone would produce a gap that large for any interviewer of this team less than ${formatPercent(RULES.interviewerAlpha, 0)} of the time (one-sided binomial test, Bonferroni-adjusted).`),
    h('div', { class: 'table-wrap' }, h('table', { class: 'iv' },
      h('caption', { class: 'sr-only' }, 'Interviewer comparison'),
      h('thead', {}, h('tr', {}, head.map(c => h('th', { scope: 'col' }, c)))),
      h('tbody', {}, rows), h('tfoot', {}, foot))));
}

function renderIcc(report) {
  if (!report.icc.length) return null;
  const top = report.icc.slice(0, 10);
  return h('section', { class: 'panel', 'aria-labelledby': 'iccTitle' },
    h('h3', { id: 'iccTitle' }, 'Interviewer effects by question'),
    h('p', { class: 'muted' }, 'The intraclass correlation (ICC) is the share of the variation in a question that lies between interviewers. The design effect 1 + (m − 1) × ICC, with m the average number of interviews per interviewer, says how much it inflates variances. Effective n is the sample size that would give the same precision without the interviewer effect. Values come from a one-way analysis of variance; p is from its F test.'),
    h('p', { class: 'muted' }, {
      area: `Interviewers are compared only with others who worked in the same ${report.names[report.roles.area]} (a nested analysis of variance), so real differences between areas are not counted. The design effect is the interviewers' part only; clustering by area adds to it, and belongs in the analysis's cluster variable. The last column gives the ICC without that adjustment.`,
      single: `Each interviewer worked in a different ${report.names[report.roles.area]}, so interviewer effects cannot be separated from differences between areas.`,
      none: 'No area column is selected. If interviewers worked in different areas, part of each ICC is real difference between areas: choose the area column under Detected columns to compare interviewers only within areas.',
    }[report.iccScope]),
    renderTable(report.iccScope === 'area'
      ? { head: ['Question', 'ICC within areas', 'Design effect', 'Effective n', 'p-value', 'ICC ignoring areas'], rows: top.map(r => [r.column, formatFixed(r.shown.rho, 3), formatFixed(r.shown.deff, 2), int.format(Math.round(r.shown.neff)), r.shown.p < 0.001 ? '< 0.001' : r.shown.p.toFixed(3), formatFixed(r.rho, 3)]) }
      : { head: ['Question', 'ICC', 'Design effect', 'Effective n', 'p-value'], rows: top.map(r => [r.column, formatFixed(r.shown.rho, 3), formatFixed(r.shown.deff, 2), int.format(Math.round(r.shown.neff)), r.shown.p < 0.001 ? '< 0.001' : r.shown.p.toFixed(3)]) }, 'Interviewer effects'),
    report.icc.length > top.length ? h('p', { class: 'muted small' }, `Showing the ${top.length} highest of ${report.icc.length} numeric questions.`) : null);
}

function renderFacts(report) {
  const facts = [];
  if (report.duration) {
    const d = report.duration;
    facts.push(h('div', { class: 'fact' }, h('h4', {}, 'Interview length'),
      h('p', { class: 'fact-value' }, `${formatNumber(d.median, 1)} min`),
      h('p', { class: 'muted' }, `Median of ${int.format(d.n)} interviews; middle half ${formatNumber(d.q1, 1)} to ${formatNumber(d.q3, 1)} minutes. From ${d.source}.`)));
  }
  if (report.weights) {
    const w = report.weights;
    facts.push(h('div', { class: 'fact' }, h('h4', {}, `Weights (${w.column})`),
      h('p', { class: 'fact-value' }, `Design effect ${formatNumber(w.deff, 2)}`),
      h('p', { class: 'muted' }, `Kish's effective sample size is ${int.format(Math.round(w.neff))} of ${int.format(w.n)} records with valid weights; the largest weight is ${formatNumber(w.ratio, 1)} times the smallest.`)));
  }
  for (const b of report.batteries) {
    facts.push(h('div', { class: 'fact' }, h('h4', {}, `Question set ${b.label}`),
      h('p', { class: 'fact-value' }, `${formatPercent(b.complete ? b.straight / b.complete : NaN)} straight`),
      h('p', { class: 'muted' }, `${int.format(b.straight)} of ${int.format(b.complete)} complete answers give the same response to all ${b.items} items.`)));
  }
  return facts.length ? h('section', { class: 'facts', 'aria-label': 'Key figures' }, facts) : null;
}

function sparkline(hist, label) {
  const W = 132;
  const H = 30;
  const n = hist.bars.length;
  const gap = n > 1 ? 1.5 : 0;
  const bw = (W - gap * (n - 1)) / n;
  const max = Math.max(...hist.bars.map(b => b.count), 1);
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', 'aria-label': label, class: 'spark' });
  hist.bars.forEach((b, k) => {
    const height = b.count ? Math.max(1.5, (b.count / max) * (H - 2)) : 0;
    const rect = s('rect', { x: (k * (bw + gap)).toFixed(2), y: (H - height).toFixed(2), width: bw.toFixed(2), height: height.toFixed(2), rx: Math.min(1.5, bw / 2).toFixed(2) });
    rect.append(s('title', {}, document.createTextNode(`${b.from === b.to ? formatNumber(b.from) : `${formatNumber(b.from)} to ${formatNumber(b.to)}`}: ${int.format(b.count)}`)));
    svg.append(rect);
  });
  return svg;
}

function renderColumns(report) {
  const rows = report.columns.map(c => {
    let summary = '';
    let chart = null;
    if (c.type === 'numeric' && c.n) {
      summary = `mean ${formatNumber(c.mean)}, median ${formatNumber(c.median)}, range ${formatNumber(c.min)} to ${formatNumber(c.max)}`;
      if (c.histogram) chart = sparkline(c.histogram, `Distribution of ${c.name}: median ${formatNumber(c.median)}, from ${formatNumber(c.min)} to ${formatNumber(c.max)}`);
    } else if (c.top) {
      summary = c.top.map(t => `${t.value.length > 28 ? `${t.value.slice(0, 27)}…` : t.value} (${int.format(t.count)})`).join(', ');
    } else if (c.type === 'datetime' && c.first != null) {
      summary = `${new Date(c.first).toISOString().slice(0, 10)} to ${new Date(c.last).toISOString().slice(0, 10)}`;
    }
    return h('tr', {},
      h('th', { scope: 'row' }, c.name, c.role ? h('span', { class: 'role-tag' }, ROLE_LABELS[c.role]) : null),
      h('td', {}, TYPE_LABEL[c.type]),
      h('td', { class: c.missingShare >= RULES.highMissing ? 'flagged' : null }, formatPercent(c.missingShare, 1)),
      h('td', {}, int.format(c.distinct)),
      h('td', { class: 'summary' }, summary),
      h('td', { class: 'chart' }, chart));
  });
  return h('section', { class: 'panel', 'aria-labelledby': 'colTitle' },
    h('h3', { id: 'colTitle' }, 'Every column'),
    h('p', { class: 'muted' }, 'Numeric summaries leave out missing-value codes. Bars show the 1st to 99th percentile; hover a bar for its range and count.'),
    h('div', { class: 'table-wrap' }, h('table', { class: 'columns' },
      h('caption', { class: 'sr-only' }, 'Column summaries'),
      h('thead', {}, h('tr', {}, ['Column', 'Type', 'Empty', 'Distinct', 'Summary', 'Distribution'].map(c => h('th', { scope: 'col' }, c)))),
      h('tbody', {}, rows))));
}

function printReport() {
  const closed = [...document.querySelectorAll('#report details:not([open])')];
  closed.forEach(d => { d.open = true; });
  window.addEventListener('afterprint', () => closed.forEach(d => { d.open = false; }), { once: true });
  window.print();
}

function reset() {
  state.table = null;
  state.report = null;
  const report = $('#report');
  report.hidden = true;
  report.replaceChildren();
  $('#file').value = '';
  $('#drop').scrollIntoView({ block: 'center' });
  $('#file').focus();
}

// ------------------------------------------------------------------ wiring

function init() {
  const input = $('#file');
  const drop = $('#drop');
  input.addEventListener('change', () => loadFile(input.files[0]));
  ['dragenter', 'dragover'].forEach(type => drop.addEventListener(type, e => {
    e.preventDefault();
    drop.classList.add('over');
  }));
  ['dragleave', 'drop'].forEach(type => drop.addEventListener(type, () => drop.classList.remove('over')));
  drop.addEventListener('drop', e => {
    e.preventDefault();
    loadFile(e.dataTransfer.files[0]);
  });
  window.addEventListener('dragover', e => e.preventDefault());
  window.addEventListener('drop', e => e.preventDefault());
  $('#sampleBtn').addEventListener('click', loadSample);
  document.documentElement.classList.add('js');
  if (new URLSearchParams(location.search).has('sample')) loadSample();
}

init();
