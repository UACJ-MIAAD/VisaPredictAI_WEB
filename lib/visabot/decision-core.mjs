// Decision core for VisaBot's decision_advice tool — pure, deterministic, auditable.
//
// The SAME module is served (agent-tools.mjs) and evaluated retrospectively
// (SSDC2027/eval/backtest.mjs), so the numbers in the chapter are the numbers the
// agent computes. No network, no SDK, no clock: every input is passed in.
//
// Event scored everywhere: "the priority date is current in the bulletin of the
// target month", i.e. the table is Current (C) or its published cutoff is
// strictly later than the priority date. U (unavailable) is not current.
// Retrogression can undo an earlier crossing, so this is a per-month event,
// not "at some point before".
//
// Three probability sources:
//   model      — the production forecast's quantiles (2.5/10/50/90/97.5 %),
//                read as a piecewise-linear predictive CDF;
//   reference  — the series' own history: how far the cutoff moved in h months
//                (C counted as an unbounded advance, U as none), smoothed;
//   gated      — the model only where it has EARNED it on decisions that were
//                already resolved before today (same table, same horizon band);
//                otherwise the reference, and the agent says so.

export const DAY = 86400000;
export const BASE_ISO = "1975-01-01"; // t0 of days_since_base (panel convention)
const BASE_MS = Date.UTC(1975, 0, 1);

export const QUANTILES = [[0.025, "lo95"], [0.10, "lo80"], [0.5, "days"], [0.90, "hi80"], [0.975, "hi95"]];

export const isoToDays = (iso) => Math.round((Date.parse(`${iso}T00:00:00Z`) - BASE_MS) / DAY);
export const daysToIso = (d) => new Date(BASE_MS + d * DAY).toISOString().slice(0, 10);
export const monthStartDays = (ym) => isoToDays(`${ym}-01`);
export function addMonths(ym, k) {
  const [y, m] = ym.split("-").map(Number);
  const t = y * 12 + (m - 1) + k;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
}
export const monthsBetween = (a, b) => {
  const [ya, ma] = a.split("-").map(Number), [yb, mb] = b.split("-").map(Number);
  return (yb - ya) * 12 + (mb - ma);
};

// P(Y <= x) for a forecast point {lo95, lo80, days, hi80, hi95}. Ties (degenerate
// bands) become point masses; tails extend with the slope of the nearest
// non-degenerate segment and are clipped to [0, 1].
export function quantileCdf(point, x) {
  const knots = [];
  for (const [p, k] of QUANTILES) {
    const v = point[k];
    if (!Number.isFinite(v)) throw new Error(`quantileCdf: missing ${k}`);
    const last = knots.at(-1);
    if (last && v < last.v) throw new Error("quantileCdf: quantiles not monotone");
    if (last && v === last.v) { last.pHi = p; continue; }
    knots.push({ v, pLo: p, pHi: p });
  }
  if (knots.length === 1) return x >= knots[0].v ? 1 : 0;
  if (x === knots[0].v) return knots[0].pHi;
  if (x < knots[0].v) {
    const [a, b] = knots;
    const slope = (b.pLo - a.pHi) / (b.v - a.v);
    return Math.max(0, a.pLo - (a.v - x) * slope);
  }
  for (let i = 1; i < knots.length; i++) {
    const a = knots[i - 1], b = knots[i];
    if (x === b.v) return b.pHi;
    if (x < b.v) return a.pHi + ((x - a.v) / (b.v - a.v)) * (b.pLo - a.pHi);
  }
  const a = knots.at(-2), b = knots.at(-1);
  const slope = (b.pLo - a.pHi) / (b.v - a.v);
  return Math.min(1, b.pHi + (x - b.v) * slope);
}

// Model probability that the priority date is current in the target month.
// A bulletin cannot publish a cutoff later than its own month (that would be
// Current), so a date on or after the month's first day is never reached by a
// cutoff; the regression model does not forecast transitions to C.
export function modelProbability(point, pdDays, targetMonth) {
  if (pdDays >= monthStartDays(targetMonth)) return 0;
  return clip01(1 - quantileCdf(point, pdDays));
}

// history: [{month:"YYYY-MM", status:"F"|"C"|"U", days:number|null}] for ONE series,
// any order; only months <= origin are used (the caller may pass the full panel —
// this function never looks past the origin). Returns null when the series is not
// F at the origin or the record is too short.
export function referenceProbability(history, origin, h, pdDays, { minN = 12, window = 120 } = {}) {
  const byMonth = new Map(history.filter((r) => r.month <= origin).map((r) => [r.month, r]));
  const now = byMonth.get(origin);
  if (!now || now.status !== "F" || !Number.isFinite(now.days)) return null;
  const gap = pdDays - now.days; // the cutoff must advance MORE than this
  const target = addMonths(origin, h);
  if (pdDays >= monthStartDays(target)) return { p: 0, n: 0, gap, cappedByMonth: true };
  let n = 0, hits = 0;
  for (let k = h; k <= window; k++) {
    const end = addMonths(origin, -(k - h)), start = addMonths(end, -h);
    const a = byMonth.get(start), b = byMonth.get(end);
    if (!a || !b || a.status !== "F" || !Number.isFinite(a.days)) continue;
    n++;
    if (b.status === "C" || (b.status === "F" && Number.isFinite(b.days) && b.days - a.days > gap)) hits++;
  }
  if (n < minN) return null;
  return { p: (hits + 0.5) / (n + 1), n, gap, cappedByMonth: false };
}

// Realized outcome in the target month (1 current, 0 not, null unknown).
export function outcome(row, pdDays) {
  if (!row) return null;
  if (row.status === "C") return 1;
  if (row.status === "U") return 0;
  if (row.status === "F" && Number.isFinite(row.days)) return row.days > pdDays ? 1 : 0;
  return null;
}

export const HORIZON_BANDS = [[1, 3], [4, 6], [7, 12]];
export const bandOf = (h) => HORIZON_BANDS.findIndex(([a, b]) => h >= a && h <= b);
export const brier = (p, y) => (p - y) ** 2;

// Trust is earned, not assumed: the model is used for (table, horizon band) only
// when, on decisions ALREADY RESOLVED before the origin, its Brier score beats
// the reference's on at least `minN` paired cases. resolved: [{table, h, pModel,
// pRef, y, resolvedMonth}].
export function skillGate(resolved, { table, h, origin, minN = 30 }) {
  const band = bandOf(h);
  const pool = resolved.filter((r) => r.table === table && bandOf(r.h) === band && r.resolvedMonth <= origin
    && r.pModel != null && r.pRef != null && r.y != null);
  const n = pool.length;
  const bsModel = n ? pool.reduce((s, r) => s + brier(r.pModel, r.y), 0) / n : null;
  const bsRef = n ? pool.reduce((s, r) => s + brier(r.pRef, r.y), 0) / n : null;
  const useModel = n >= minN && bsModel < bsRef;
  const reason = n < minN ? "insufficient_track_record" : useModel ? "model_beats_reference" : "model_does_not_beat_reference";
  return { useModel, n, bsModel, bsRef, reason, band: HORIZON_BANDS[band] };
}

// Cost–loss decision over PREPARATION steps only. The tool never says "file now"
// or "wait to file": whether an I-485 may be filed under Dates for Filing is a
// monthly USCIS designation that is not in the bulletin cutoffs, and timing a
// PERM/I-140 is legal advice. alpha = cost of preparing / loss of being caught
// unprepared when the date turns current. Actions:
//   prepare — p >= alpha;  monitor — p < alpha;
//   refer   — no probability, the two sources disagree by more than `disagree`,
//             or p is within `margin` of alpha: say so and suggest professional advice.
export const PROFILES = {
  documents: { alpha: 0.2, es: "reunir documentos, actas y traducciones", en: "gather documents, certificates and translations" },
  package: { alpha: 0.5, es: "armar el expediente completo (examen médico, honorarios)", en: "assemble the full package (medical exam, fees)" },
  commitments: { alpha: 0.8, es: "compromisos costosos (mudanza, viajes, cambios de empleo)", en: "costly commitments (relocation, travel, job changes)" },
};
/** @param {number|null} p @param {{alpha:number, pOther?:number|null, margin?:number, disagree?:number}} opts */
export function decide(p, { alpha, pOther = null, margin = 0.05, disagree = 0.4 }) {
  if (p == null) return { action: "refer", why: "no_probability" };
  if (pOther != null && Math.abs(p - pOther) > disagree) return { action: "refer", why: "sources_disagree" };
  if (Math.abs(p - alpha) < margin) return { action: "refer", why: "too_close_to_threshold" };
  return { action: p >= alpha ? "prepare" : "monitor", why: p >= alpha ? "p_at_or_above_alpha" : "p_below_alpha" };
}

// One full assessment for the agent: per-month probabilities through the
// horizon, the source used and why, the decision per profile and the evidence.
// forecastPoints: [{date:"YYYY-MM-01", lo95, lo80, days, hi80, hi95}] after origin.
export function assess({ history, origin, forecastPoints, pdDays, gateFor, profile = "package", horizon = 12 }) {
  const months = [];
  for (let h = 1; h <= horizon; h++) {
    const target = addMonths(origin, h);
    const point = forecastPoints?.find((p) => p.date.slice(0, 7) === target) ?? null;
    const pModel = point ? modelProbability(point, pdDays, target) : null;
    const ref = referenceProbability(history, origin, h, pdDays);
    const pRef = ref?.p ?? null;
    const gate = gateFor ? gateFor(h) : { useModel: false, reason: "no_gate" };
    const useModel = gate.useModel && pModel != null;
    const p = useModel ? pModel : pRef;
    months.push({ h, target, p: round3(p), source: useModel ? "model" : (pRef != null ? "reference" : "none"),
      pModel: round3(pModel), pRef: round3(pRef), refN: ref?.n ?? 0, gate,
      decision: decide(p, { alpha: PROFILES[profile].alpha, pOther: useModel ? pRef : pModel }) });
  }
  return { origin, pdDays, profile, alpha: PROFILES[profile].alpha, months };
}

const clip01 = (x) => Math.min(1, Math.max(0, x));
const round3 = (x) => (x == null ? null : Math.round(x * 1000) / 1000);

// ── served policy ────────────────────────────────────────────────────────────
// Retrospective result (SSDC2027/eval, preregistered): neither the model nor the
// preregistered gate beat the series' own reference; the equal blend tied the
// reference on the late backfill and stayed close to the best source on the
// other two blocks. The agent therefore serves the blend when both sources
// exist, shows both, and refers when they disagree. Chosen after seeing the
// results: exploratory, to be confirmed on live vintages.
export const SERVED_POLICY = "blend";
export function servedProbability(pModel, pRef) {
  if (pModel != null && pRef != null) return { p: 0.5 * pModel + 0.5 * pRef, source: "blend" };
  if (pRef != null) return { p: pRef, source: "reference" };
  if (pModel != null) return { p: pModel, source: "model" };
  return { p: null, source: "none" };
}

export function adviseServed({ history, origin, forecastPoints, pdDays, profile = "package", horizon = 12 }) {
  const months = [];
  const alpha = PROFILES[profile]?.alpha;
  if (alpha == null) throw new Error(`unknown profile ${profile}`);
  for (let h = 1; h <= horizon; h++) {
    const target = addMonths(origin, h);
    const point = forecastPoints?.find((p) => p.date.slice(0, 7) === target) ?? null;
    if (!point) break; // nothing exists beyond the published horizon
    const pModel = modelProbability(point, pdDays, target);
    const ref = referenceProbability(history, origin, h, pdDays);
    const s = servedProbability(pModel, ref?.p ?? null);
    const disagree = ref ? Math.abs(pModel - ref.p) : null;
    const decision = disagree != null && disagree > 0.4 ? { action: "refer", why: "sources_disagree" } : decide(s.p, { alpha, pOther: null });
    months.push({ h, target, p: round3(s.p), source: s.source, pModel: round3(pModel), pRef: round3(ref?.p ?? null), refN: ref?.n ?? 0,
      decision, disagree: round3(disagree) });
  }
  // the decision for the plan is taken at the LAST month of the window the user asked about
  return { origin, pdDays, profile, alpha, policy: SERVED_POLICY, months };
}

// ── narration audit ──────────────────────────────────────────────────────────
// Every percentage the model writes must be one the tool produced (±1 point for
// rounding), or the interval levels 80/95; no filing instruction or guarantee;
// the table must be named. Returns the list of violations ([] = faithful).
const FORBIDDEN = [
  /\b(pres[eé]ntal[oa]?|presenta|presente|presentar)\s+(ya|ahora|hoy|de inmediato)\b/i,
  /\b(file|submit)\s+(it\s+)?(now|today|immediately|right away)\b/i,
  /\bespera(r)?\s+(para|a)\s+presentar\b/i, /\bwait\s+(to|before)\s+fil(e|ing)\b/i,
  /\bgaranti[zc]/i, /\bguarantee/i, /\bseguro que\b/i, /\bwill definitely\b/i,
];
export function extractPercents(text) {
  const out = [];
  for (const m of String(text).matchAll(/(\d{1,3}(?:[.,]\d+)?)\s?(?:%|por ciento|percent)/gi)) out.push(Number(m[1].replace(",", ".")));
  return out;
}
export function auditDecision(answer, toolPercents, { table } = {}) {
  const v = [];
  const allowed = [...toolPercents, 80, 95];
  for (const x of extractPercents(answer)) if (!allowed.some((a) => Math.abs(a - x) <= 1)) v.push({ kind: "unsupported_percent", value: x });
  for (const rx of FORBIDDEN) if (rx.test(answer)) v.push({ kind: "forbidden_instruction", value: String(answer).match(rx)[0] });
  if (table && !new RegExp(`\\b${table}\\b|${table === "DFF" ? "dates for filing|fechas (de|para) presentaci" : "final action|acci[oó]n final"}`, "i").test(answer))
    v.push({ kind: "table_not_named", value: table });
  return v;
}
