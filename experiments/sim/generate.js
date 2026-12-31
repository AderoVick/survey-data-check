/*
 * Synthetic surveys with a known truth, for the simulation study.
 *
 * Every survey is written as CSV text, so the study runs it through the same
 * parser and engine as a file dropped on the page. Nothing here imports the
 * engine: the generator only knows what it planted.
 */

/** sfc32: small, fast, seedable. Returns floats in [0, 1). */
export function rng(...seeds) {
  let a = 0x9e3779b9;
  let b = 0x243f6a88;
  let c = 0xb7e15162;
  let d = 1;
  for (const s of seeds) {
    // Mix each seed in with a 32-bit hash so nearby seeds give unrelated streams.
    let h = Math.imul((s >>> 0) ^ 0x85ebca6b, 0xc2b2ae35);
    h ^= h >>> 16;
    a ^= h;
    b = Math.imul(b ^ h, 0x27d4eb2f);
    c += h;
    d = (d + 0x6d2b79f5) | 0;
  }
  const next = () => {
    a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0;
    const t = (a + b + d) | 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  };
  for (let i = 0; i < 24; i++) next();
  return next;
}

/** Standard normal by Box-Muller. */
export function normal(u) {
  let x = u();
  while (x <= 0) x = u();
  return Math.sqrt(-2 * Math.log(x)) * Math.cos(2 * Math.PI * u());
}

/**
 * Every setting of the generator. Kept as strict JSON between the markers so that
 * experiments/build_paper.py can read it for the paper's table of settings.
 */
// generator:start
export const GENERATOR = {
  "honestMinutes": 45,
  "madeMinutes": 15,
  "minutesSdLog": 0.35,
  "paceSdLog": 0.15,
  "straightRate": 0.05,
  "missRate": 0.03,
  "rateSdLog": 0.5,
  "rateCap": 0.5,
  "madeStraight": 0.5,
  "madeSharedGps": 0.5,
  "fakeSpots": 2,
  "madeMissDivisor": 3,
  "items": 8,
  "scale": 5,
  "perRegion": 3,
  "gpsSdDegrees": 0.05,
  "questions": 20,
  "iccLevels": [0, 0.01, 0.02, 0.05, 0.1]
};
// generator:end
const G = GENERATOR;

const pad = (n, w) => String(n).padStart(w, '0');
const BASE = Date.UTC(2026, 2, 2, 7, 0, 0);
const iso = ms => new Date(ms).toISOString().slice(0, 19);

/**
 * Interviewer-checks survey (study A).
 *
 * k interviewers, m interviews each, three interviewers per region. Honest
 * interviews last about 45 minutes; 5% of respondents give the same answer
 * to all eight rating items; each answer is missing with probability 3%;
 * every household has its own GPS point. In a "varied" team each honest
 * interviewer has their own pace (sd 15% on the log scale) and their own
 * straightlining and missing-answer rates (sd 0.5 on the log scale), the
 * ordinary differences between honest interviewers.
 *
 * When share > 0, interviewer E01 makes up that share of their interviews
 * (rounded to whole interviews). A made-up interview lasts about 15 minutes,
 * is straightlined half the time, records one of two fixed GPS points half
 * the time, and skips answers at a third of the usual rate.
 */
export function interviewerSurvey({ k, m, varied, share, seed }) {
  const u = rng(seed, 1);
  const regions = Math.ceil(k / G.perRegion);
  const centre = Array.from({ length: regions }, () => [-1.5 + 3 * u(), 34 + 3 * u()]);
  const fakeSpots = Array.from({ length: G.fakeSpots }, () => [centre[0][0] + G.gpsSdDegrees * normal(u), centre[0][1] + G.gpsSdDegrees * normal(u)]);
  const people = Array.from({ length: k }, (_, j) => ({
    name: `E${pad(j + 1, 2)}`,
    region: Math.floor(j / G.perRegion),
    pace: varied ? Math.exp(G.paceSdLog * normal(u)) : 1,
    slRate: varied ? Math.min(G.rateCap, G.straightRate * Math.exp(G.rateSdLog * normal(u))) : G.straightRate,
    missRate: varied ? Math.min(G.rateCap, G.missRate * Math.exp(G.rateSdLog * normal(u))) : G.missRate,
  }));
  const nFake = share > 0 ? Math.round(share * m) : 0;
  const header = ['submission_id', 'enumerator', 'region', 'start_time', 'end_time', 'latitude', 'longitude', 'age', 'hh_size'];
  for (let q = 1; q <= G.items; q++) header.push(`q5_${q}`);
  const lines = [header.join(',')];
  let id = 0;
  for (const [j, p] of people.entries()) {
    // Which of this interviewer's interviews are made up: a random subset.
    const fake = new Uint8Array(m);
    if (j === 0 && nFake) {
      const order = Array.from({ length: m }, (_, i) => i);
      for (let i = m - 1; i > 0; i--) {
        const r = Math.floor(u() * (i + 1));
        [order[i], order[r]] = [order[r], order[i]];
      }
      for (let i = 0; i < nFake; i++) fake[order[i]] = 1;
    }
    const [clat, clon] = centre[p.region];
    for (let i = 0; i < m; i++) {
      id++;
      const made = fake[i] === 1;
      const minutes = made ? G.madeMinutes * Math.exp(G.minutesSdLog * normal(u)) : G.honestMinutes * p.pace * Math.exp(G.minutesSdLog * normal(u));
      const start = BASE + Math.floor(u() * 30) * 86400000 + Math.floor(u() * 9 * 3600) * 1000;
      const end = start + Math.round(minutes * 60) * 1000;
      let lat;
      let lon;
      if (made && u() < G.madeSharedGps) [lat, lon] = fakeSpots[Math.floor(u() * G.fakeSpots)];
      else [lat, lon] = [clat + G.gpsSdDegrees * normal(u), clon + G.gpsSdDegrees * normal(u)];
      const miss = made ? p.missRate / G.madeMissDivisor : p.missRate;
      const cell = value => (u() < miss ? '' : String(value));
      const age = Math.max(18, Math.min(90, Math.round(40 + 14 * normal(u))));
      const size = Math.max(1, Math.min(15, Math.round(4.5 + 2 * normal(u))));
      const row = [`S${pad(id, 6)}`, p.name, `R${p.region + 1}`, iso(start), iso(end), lat.toFixed(5), lon.toFixed(5), cell(age), cell(size)];
      const straight = u() < (made ? G.madeStraight : p.slRate);
      const level = 1 + Math.floor(u() * G.scale);
      const latent = normal(u);
      for (let q = 0; q < G.items; q++) {
        const answer = straight ? level : Math.max(1, Math.min(G.scale, Math.round(3 + 0.9 * latent + 0.9 * normal(u))));
        row.push(cell(answer));
      }
      lines.push(row.join(','));
    }
  }
  return {
    csv: lines.join('\n') + '\n',
    truth: { falsifier: nFake ? 'E01' : null, made: nFake, people: people.map(p => p.name) },
  };
}

/** True interviewer ICC for each of the 20 questions in study B: four at each level. */
export const ICC_LEVELS = G.iccLevels;
export const QUESTIONS = G.questions;

/**
 * Interviewer-effect survey (study B).
 *
 * k interviewers, m interviews each, three interviewers per region. Question
 * v01..v20 is  50 + 10 (sqrt(tau) a_region + sqrt(rho) b_interviewer
 * + sqrt(1 - tau - rho) e),  rounded to two decimals, with a, b and e
 * independent standard normals. rho is the interviewers' share of the total
 * variance and tau the regions' share; within regions the interviewer ICC is
 * rho / (1 - tau).
 */
export function effectSurvey({ k, m, tau, seed }) {
  const u = rng(seed, 2);
  const regions = Math.ceil(k / G.perRegion);
  const rhos = Array.from({ length: QUESTIONS }, (_, q) => ICC_LEVELS[Math.floor(q / (QUESTIONS / ICC_LEVELS.length))]);
  const a = Array.from({ length: QUESTIONS }, () => Array.from({ length: regions }, () => normal(u)));
  const b = Array.from({ length: QUESTIONS }, () => Array.from({ length: k }, () => normal(u)));
  const header = ['submission_id', 'enumerator', 'region', 'start_time', 'end_time'];
  for (let q = 1; q <= QUESTIONS; q++) header.push(`v${pad(q, 2)}`);
  const lines = [header.join(',')];
  let id = 0;
  for (let j = 0; j < k; j++) {
    const r = Math.floor(j / G.perRegion);
    for (let i = 0; i < m; i++) {
      id++;
      const start = BASE + Math.floor(u() * 30) * 86400000 + Math.floor(u() * 9 * 3600) * 1000;
      const end = start + Math.round(G.honestMinutes * Math.exp(G.minutesSdLog * normal(u)) * 60) * 1000;
      const row = [`S${pad(id, 6)}`, `E${pad(j + 1, 2)}`, `R${r + 1}`, iso(start), iso(end)];
      for (let q = 0; q < QUESTIONS; q++) {
        const rho = rhos[q];
        const y = Math.sqrt(tau) * a[q][r] + Math.sqrt(rho) * b[q][j] + Math.sqrt(1 - tau - rho) * normal(u);
        row.push((50 + 10 * y).toFixed(2));
      }
      lines.push(row.join(','));
    }
  }
  return { csv: lines.join('\n') + '\n', truth: { rhos, tau, regions } };
}
