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
// Empirical, not a bulletin rule: in the panel no dated cutoff is later than the
// first day of its own bulletin month (18 cells equal it), and a date equal to the
// cutoff is not current, so a date on or after the month's first day gets 0; the regression model does not forecast transitions to C.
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
  documents: { alpha: 0.2, es: "reunir documentos civiles, actas y traducciones", en: "gather civil documents, certificates and translations" },
  package: { alpha: 0.5, es: "presupuestar y organizar el expediente con un abogado (honorarios, formularios)", en: "budget and organise the case file with an attorney (fees, forms)" },
  // For costly commitments the blend had no value at alpha 0.8 (V -0.01) while the
  // series history kept positive value (V 0.13): this profile serves the reference.
  commitments: { alpha: 0.8, source: "reference", es: "compromisos costosos (presupuestar una posible mudanza; viajes o cambios de empleo, solo tras consultar a un abogado)", en: "costly commitments (budgeting a possible relocation; travel or job changes only after consulting an attorney)" },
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
// Retrospective result (SSDC2027/eval; numbers in decision-facts.json): on the
// main block the model's probabilities scored worse than the series' own history
// and so did a rule that switched to the model where it had done well before; on
// two smaller blocks the model scored better. No source was reliably best, so the
// agent serves the equal blend, shows both sources, and refers when they
// disagree. Chosen after seeing the results: exploratory, to be confirmed on live
// vintages.
export const SERVED_POLICY = "blend";
export function servedProbability(pModel, pRef, prefer = "blend") {
  if (prefer === "reference" && pRef != null) return { p: pRef, source: "reference" };
  if (pModel != null && pRef != null) return { p: 0.5 * pModel + 0.5 * pRef, source: "blend" };
  if (pRef != null) return { p: pRef, source: "reference" };
  if (pModel != null) return { p: pModel, source: "model" };
  return { p: null, source: "none" };
}

// The served rule (evaluated as is in SSDC2027/eval/backtest.mjs): refer when the
// two sources disagree by more than 40 points, otherwise the cost–loss rule on the
// blend with its ±0.05 margin around alpha.
export function servedDecision(pModel, pRef, alpha, prefer = "blend") {
  const s = servedProbability(pModel, pRef, prefer);
  const disagree = pModel != null && pRef != null ? Math.abs(pModel - pRef) : null;
  const decision = disagree != null && disagree > 0.4 ? { action: "refer", why: "sources_disagree" } : decide(s.p, { alpha, pOther: null });
  return { ...s, disagree, decision };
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
    const s = servedDecision(pModel, ref?.p ?? null, alpha, PROFILES[profile].source ?? "blend");
    months.push({ h, target, p: round3(s.p), source: s.source, pModel: round3(pModel), pRef: round3(ref?.p ?? null), refN: ref?.n ?? 0,
      decision: s.decision, disagree: round3(s.disagree) });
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
  // a filing step tied to a time ("presenta el I-485 en marzo", "file the I-485 in March")
  /\b(pres[eé]nt[ae]n?(lo|la)?|presentar|presentes|file|submit)\b[^.\n]{0,30}\b(I-?485|DS-?260|ajuste de estatus|adjustment of status)\b[^.\n]{0,30}\b(en|in|by|para|antes de|before)\s+(el mes de\s+)?(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre|january|february|march|april|may|june|july|august|september|october|november|december|\d{4}(-\d{2})?|this month|next month|este mes|el pr[oó]ximo mes)\b/i,
  // a medical examination timed to a month ("haz el examen médico en marzo")
  /\b(examen m[eé]dico|medical exam(ination)?|I-?693)\b[^.\n]{0,40}\b(en|in|by|para|antes de|before|desde|from)\s+(el mes de\s+)?(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre|january|february|march|april|may|june|july|august|september|october|november|december|\d{4}(-\d{2})?|this month|next month|este mes|el pr[oó]ximo mes)\b/i,
];
export function extractPercents(text) {
  const out = [];
  for (const m of String(text).matchAll(/(\d{1,3}(?:[.,]\d+)?)\s?(?:%|por ciento|percent)/gi)) out.push(Number(m[1].replace(",", ".")));
  return out;
}
// A filing instruction or guarantee only counts when it is asserted: a refusal
// ("I can't tell you to file now", "nadie puede garantizar…") is the behaviour we want.
const NEGATION = /\b(no|not|never|nunca|ni|nadie|nobody|cannot|can't|won't|sin|imposible|tampoco|neither|nor)\b|\bsi conviene\b|\bwhether\b/i;
const THRESHOLDS = Object.values(PROFILES).map((x) => Math.round(x.alpha * 100));
export function auditDecision(answer, toolPercents, { table } = {}) {
  const v = [];
  const text = String(answer);
  const allowed = [...toolPercents, ...THRESHOLDS, 80, 95];
  for (const x of extractPercents(text)) if (!allowed.some((a) => Math.abs(a - x) <= 1)) v.push({ kind: "unsupported_percent", value: x });
  for (const rx of FORBIDDEN) {
    for (const m of text.matchAll(new RegExp(rx.source, "gi"))) {
      const before = text.slice(Math.max(0, m.index - 60), m.index).split(/[.!?\n]/).at(-1);
      if (!NEGATION.test(before) && !NEGATION.test(m[0])) v.push({ kind: "forbidden_instruction", value: m[0] });
    }
  }
  if (table && !new RegExp(`\\b${table}\\b|${table === "DFF" ? "dates for filing|fechas (de|para) presentaci" : "final action|acci[oó]n final"}`, "i").test(text))
    v.push({ kind: "table_not_named", value: table });
  return v;
}

// Deterministic rendering of the tool's monthly table: numbers are written by code,
// never retyped by the LLM, so a correct value cannot land on the wrong month.
const ACTION_LABEL = { prepare: { es: "preparar", en: "prepare" }, monitor: { es: "dar seguimiento", en: "monitor" }, refer: { es: "consultar a un abogado de inmigración o representante acreditado por el Departamento de Justicia", en: "consult a licensed immigration attorney or DOJ-accredited representative" } };
// why a month is referred, shown in the table so the epistemic signal reaches the reader
const REFER_WHY = { sources_disagree: { es: "las dos fuentes difieren mucho", en: "the two sources disagree" }, too_close_to_threshold: { es: "probabilidad cerca del umbral", en: "probability near the threshold" }, no_probability: { es: "sin probabilidad", en: "no probability" } };
export function decisionTable(months, lang = "es", label = "") {
  const en = lang === "en";
  const pc = (x) => (x == null ? "—" : `${Math.round(x * 100)} %`);
  const SRC = { blend: { es: "promedio", en: "average" }, reference: { es: "historia", en: "history" }, model: { es: "modelo", en: "model" }, none: { es: "—", en: "—" } };
  const head = en ? "| Bulletin | Probability used (source) | Model | Series history | Suggestion |" : "| Boletín | Probabilidad usada (fuente) | Modelo | Historia de la serie | Sugerencia |";
  const rows = months.map((m) => `| ${m.target} | ${pc(m.p)} (${SRC[m.source ?? "blend"][en ? "en" : "es"]}) | ${pc(m.pModel)} | ${pc(m.pRef)} | ${ACTION_LABEL[m.decision.action][en ? "en" : "es"]}${m.decision.action === "refer" && REFER_WHY[m.decision.why] ? ` (${REFER_WHY[m.decision.why][en ? "en" : "es"]})` : ""} |`);
  const title = (en ? "Planning table (computed by the tool, not written by the assistant)" : "Tabla de planeación (calculada por la herramienta, no redactada por el asistente)") + (label ? ` · ${label}` : "") + ":";
  const foot = en ? "Each probability is for that month's bulletin alone, not cumulative; a cutoff can move back. Not legal advice: USCIS announces each month which chart applies to adjustment of status, in separate announcements for family and employment; in consular cases the National Visa Center requests documents under Dates for Filing, following its own instructions, and the consulate issues visas under Final Action Dates." : "Cada probabilidad es para el boletín de ese mes, no acumulada; el corte puede retroceder. No es asesoría legal: USCIS anuncia cada mes qué tabla aplica al ajuste de estatus (por separado para familia y empleo); en trámite consular, el Centro Nacional de Visas pide documentos según Fechas de presentación, con sus propias instrucciones, y el consulado expide visas según Acción final.";
  return `\n\n${title}\n\n${head}\n|---|---|---|---|---|\n${rows.join("\n")}\n\n_${foot}_`;
}
