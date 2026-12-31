/*
 * The simulation study: build surveys with a known truth, run each one through
 * the tool's own parser and engine, and keep what the report says.
 *
 * Runs in a headless browser (experiments/harness.html, driven by run_study.py),
 * which imports the same modules as the tool's web page.
 */
import { parseDelimited, buildTable } from '../../docs/assets/parse.js';
import { analyze, RULES } from '../../docs/assets/engine.js';
import { interviewerSurvey, effectSurvey, QUESTIONS } from './generate.js';

export const SEED = 20261231;

/** Study A: the interviewer table. One cell per team size, workload, team type and share made up. */
export const CELLS_A = [];
for (const k of [6, 12, 24])
  for (const m of [10, 20, 40, 80])
    for (const varied of [false, true])
      for (const share of [0, 0.1, 0.25, 0.5, 1]) CELLS_A.push({ k, m, varied, share });

/** Study B: interviewer effects. One cell per team size, workload and regional share of variance. */
export const CELLS_B = [];
for (const k of [6, 12, 24])
  for (const m of [10, 20, 40, 80])
    for (const tau of [0, 0.05, 0.1]) CELLS_B.push({ k, m, tau });

const CHECKS = ['fast', 'straightlining', 'missing', 'gps'];

/**
 * Candidate thresholds for the revised interviewer rule: how far above the rest of the team (margin, in
 * share points) and how many times as high (ratio) a rate must be. The binomial test and the minimum
 * of three cases are the same in every variant. The tuning run scores all of them on surveys that the
 * main run never sees; the engine then uses the variant chosen by the rule stated in the paper.
 */
export const VARIANTS = [];
for (const margin of [0.1, 0.15, 0.2]) for (const ratio of [2, 3]) VARIANTS.push({ margin, ratio });

function variantFlags(row, k, { margin, ratio }) {
  return CHECKS.filter(c => {
    const t = row.tests[c];
    return t && t.x >= RULES.interviewerMinCount && t.rate >= t.rest + margin && t.rate >= ratio * t.rest
      && t.p < RULES.interviewerAlpha / k[c];
  });
}

// Records keep six decimals of each estimate and four significant digits of each p-value, which is
// more than any summary needs and keeps the saved files small. Flags are set from the full values.
const r6 = x => (Number.isFinite(x) ? Number(x.toFixed(6)) : '');
const p4 = x => (Number.isFinite(x) ? Number(x.toPrecision(4)) : '');

/** The interviewer flags exactly as the published tool (commit 668b4e5) sets them, from the report's own summaries. */
export function publishedFlags(s, overall) {
  const flags = [];
  if (s.durations >= 5 && s.medianMinutes < 0.5 * overall.medianMinutes) flags.push('fast');
  if (s.straight >= 3 && s.straightRate > Math.max(3 * overall.straightRate, overall.straightRate + 0.1)) flags.push('straightlining');
  if (s.missingRate > overall.missingRate + 0.1 && s.missingRate > 2 * overall.missingRate) flags.push('missing');
  if (s.sharedGps >= 3 && s.sharedGpsRate > 0.2) flags.push('gps');
  return flags;
}

function report(csv) {
  const parsed = parseDelimited(csv);
  return analyze(buildTable(parsed.rows, { format: 'CSV', delimiter: parsed.delimiter }), { now: Date.UTC(2026, 11, 31) });
}

/**
 * One survey of study A. Returns a flat record: the cell, the replicate and,
 * for the published rule ("old") and the rule the engine now applies ("new"),
 * the falsifier's flags (if there is one) and per check how many honest
 * interviewers were flagged.
 */
export function runA(cellIndex, rep, offset = 0) {
  const cell = CELLS_A[cellIndex];
  const { csv, truth } = interviewerSurvey({ ...cell, seed: SEED + offset + 1000003 * cellIndex + rep });
  const r = report(csv);
  if (r.roles.enumerator == null || !r.interviewers) throw new Error('interviewer column not detected');
  const out = { cell: cellIndex, rep, honest: 0, made: truth.made };
  for (const rule of ['old', 'new'])
    for (const c of [...CHECKS, 'any']) {
      out[`h_${rule}_${c}`] = 0;
      out[`f_${rule}_${c}`] = '';
    }
  VARIANTS.forEach((_, v) => { out[`h_v${v}`] = 0; out[`f_v${v}`] = ''; });
  // Interviewers with data for each check: the Bonferroni divisor.
  const k = Object.fromEntries(CHECKS.map(c => [c, r.interviewers.rows.filter(row => row.tests[c]).length]));
  out.engine_mismatch = 0;
  // The falsifier's own rates, as the interviewer table shows them (empty without a falsifier).
  for (const key of ['median', 'quick', 'straight', 'missing', 'gps']) out[`fr_${key}`] = '';
  for (const row of r.interviewers.rows) {
    const sets = { old: publishedFlags(row, r.interviewers.overall), new: row.flags };
    const isFalsifier = row.name === truth.falsifier;
    if (!isFalsifier) out.honest++;
    VARIANTS.forEach((variant, v) => {
      const flags = variantFlags(row, k, variant);
      const engineVariant = variant.margin === RULES.interviewerMargin && variant.ratio === RULES.interviewerRatio;
      if (engineVariant && flags.join() !== row.flags.join()) out.engine_mismatch++;
      if (isFalsifier) out[`f_v${v}`] = flags.length ? 1 : 0;
      else if (flags.length) out[`h_v${v}`]++;
    });
    for (const [rule, flags] of Object.entries(sets)) {
      if (isFalsifier) {
        for (const c of CHECKS) out[`f_${rule}_${c}`] = flags.includes(c) ? 1 : 0;
        out[`f_${rule}_any`] = flags.length ? 1 : 0;
      } else {
        for (const c of CHECKS) if (flags.includes(c)) out[`h_${rule}_${c}`]++;
        if (flags.length) out[`h_${rule}_any`]++;
      }
    }
    if (isFalsifier) {
      out.fr_median = r6(row.medianMinutes);
      out.fr_quick = r6(row.quickRate);
      out.fr_straight = r6(row.straightRate);
      out.fr_missing = r6(row.missingRate);
      out.fr_gps = r6(row.sharedGpsRate);
    }
  }
  out.team_median = r6(r.interviewers.overall.medianMinutes);
  out.team_quick = r6(r.interviewers.overall.quickRate);
  out.team_straight = r6(r.interviewers.overall.straightRate);
  out.team_missing = r6(r.interviewers.overall.missingRate);
  return out;
}

/**
 * One survey of study B. Returns one record per question: the true ICC, the
 * ICC and p-value ignoring areas (what the published tool flagged on), the
 * ICC and p-value within areas (what the engine now flags on when it finds
 * an area column), and both flags.
 */
export function runB(cellIndex, rep, offset = 0) {
  const cell = CELLS_B[cellIndex];
  const { csv, truth } = effectSurvey({ ...cell, seed: SEED + offset + 7000003 * (cellIndex + 1) + rep });
  const r = report(csv);
  if (r.roles.enumerator == null) throw new Error('interviewer column not detected');
  if (r.iccScope !== 'area') throw new Error('area column not detected');
  const out = [];
  for (let q = 0; q < QUESTIONS; q++) {
    const name = `v${String(q + 1).padStart(2, '0')}`;
    const icc = r.icc.find(x => x.column === name);
    if (!icc || !icc.adjusted) throw new Error(`no ICC for ${name}`);
    out.push({
      cell: cellIndex,
      rep,
      q: q + 1,
      rho: truth.rhos[q],
      est: r6(icc.rho),
      p: p4(icc.p),
      old_flag: icc.rho >= RULES.iccFlag && icc.p < RULES.iccP ? 1 : 0,
      adj: r6(icc.adjusted.rho),
      adj_p: p4(icc.adjusted.p),
      new_flag: icc.shown.rho >= RULES.iccFlag && icc.shown.p < RULES.iccP ? 1 : 0,
    });
  }
  return out;
}
