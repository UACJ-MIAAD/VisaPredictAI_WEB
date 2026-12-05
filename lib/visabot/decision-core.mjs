// Decision core for VisaBot's decision_advice tool — pure, deterministic, auditable.
//
// The SAME module is served (agent-tools.mjs) and evaluated retrospectively
// (SSDC2027/eval/backtest.mjs), so the numbers in the chapter are the numbers the
// agent computes. No network, no SDK, no clock: every input is passed in.
//
// Event scored everywhere: "the priority date is current in the bulletin of the
// target month", i.e. the table is Current (C) or its published cutoff is
// strictly later than the priority date. U (unauthorized: no numbers authorized) is not current.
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
// The quantiles are validated first (a malformed point throws). Empirical, not a
// bulletin rule: in the panel no dated cutoff is later than the first day of its own
// bulletin month (18 cells equal it), so a date on or after that day can only become
// current through a switch to Current (C), which the regression model does not
// forecast: there it has no probability to give (null), not a zero.
export function modelProbability(point, pdDays, targetMonth) {
  const below = quantileCdf(point, pdDays);
  if (pdDays >= monthStartDays(targetMonth)) return null;
  return clip01(1 - below);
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
  // A date on or after the target month's first day is beyond every dated cutoff seen
  // in the panel, so only a switch to Current (C) can make it current: count only those.
  const cappedByMonth = pdDays >= monthStartDays(target);
  let n = 0, hits = 0;
  for (let k = h; k <= window; k++) {
    const end = addMonths(origin, -(k - h)), start = addMonths(end, -h);
    const a = byMonth.get(start), b = byMonth.get(end);
    if (!a || !b || a.status !== "F" || !Number.isFinite(a.days)) continue;
    n++;
    if (b.status === "C" || (!cappedByMonth && b.status === "F" && Number.isFinite(b.days) && b.days - a.days > gap)) hits++;
  }
  if (n < minN) return null;
  return { p: (hits + 0.5) / (n + 1), n, gap, cappedByMonth };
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
  documents: { alpha: 0.2, es: "reunir documentos civiles y traducciones (los certificados de antecedentes y el examen médico vencen; esta probabilidad no les pone fecha)", en: "gather civil documents and translations (police certificates and the medical examination expire; this probability does not time them)" },
  package: { alpha: 0.5, es: "presupuestar y organizar el expediente con un abogado (honorarios, formularios)", en: "budget and organise the case file with an attorney (fees, forms)" },
  // For costly commitments the blend had no value at alpha 0.8 (V -0.01) while the
  // series history kept positive value (V 0.13): this profile serves the reference.
  commitments: { alpha: 0.8, source: "reference", es: "compromisos costosos (presupuestar una posible mudanza; viajes o cambios de empleo, solo tras consultar a un abogado)", en: "costly commitments (budgeting a possible relocation; travel or job changes only after consulting an attorney)" },
};
// Every comparison is made on the whole percentage points the user is shown (pts),
// so the table, the suggestion and the text can never disagree: consult when the
// probability is 5 points or less from alpha, or when the two sources differ by 40
// points or more. Inclusive on purpose: it refers in every case the protocol's rule on
// unrounded values (|p - alpha| < 0.05, difference > 0.40) refers, and also at the
// exact borders the user sees. Served since 1-dec-2026; the chapter reports the
// protocol's rule as primary and this one as a declared deviation.
export const pts = (x) => (x == null ? null : Math.round(x * 100));
/** @param {number|null} p @param {{alpha:number, pOther?:number|null, margin?:number, disagree?:number}} opts */
export function decide(p, { alpha, pOther = null, margin = 0.05, disagree = 0.4 }) {
  if (p == null) return { action: "refer", why: "no_probability" };
  const P = pts(p), A = pts(alpha);
  if (pOther != null && Math.abs(P - pts(pOther)) >= pts(disagree)) return { action: "refer", why: "sources_disagree" };
  if (Math.abs(P - A) <= pts(margin)) return { action: "refer", why: "too_close_to_threshold" };
  return { action: P >= A ? "prepare" : "monitor", why: P >= A ? "p_at_or_above_alpha" : "p_below_alpha" };
}

// One full assessment for the agent: per-month probabilities through the
// horizon, the source used and why, the decision per profile and the evidence.
// forecastPoints: [{date:"YYYY-MM-01", lo95, lo80, days, hi80, hi95}] after origin.
export function assess({ history, origin, forecastPoints, pdDays, gateFor, profile = "package", horizon = 12 }) {
  const months = [];
  for (let h = 1; h <= horizon; h++) {
    const target = addMonths(origin, h);
    const point = forecastPoints?.find((p) => p.date.slice(0, 7) === target) ?? null;
    let pModel = null;
    try { pModel = point ? modelProbability(point, pdDays, target) : null; } catch { pModel = null; } // malformed quantiles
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
  if (prefer === "reference") return pRef != null ? { p: pRef, source: "reference" } : { p: null, source: "none" };
  if (pModel != null && pRef != null) return { p: 0.5 * pModel + 0.5 * pRef, source: "blend" };
  if (pRef != null) return { p: pRef, source: "reference" };
  if (pModel != null) return { p: pModel, source: "model" };
  return { p: null, source: "none" };
}

// The served rule: refer when the two sources differ by 40 whole points or more,
// otherwise the cost–loss rule on the blend, consulting within 5 points of alpha
// (decide). SSDC2027/eval/backtest.mjs reports it next to the protocol's rule.
export function servedDecision(pModel, pRef, alpha, prefer = "blend") {
  const s = servedProbability(pModel, pRef, prefer);
  const disagree = pModel != null && pRef != null ? Math.abs(pModel - pRef) : null;
  const decision = disagree != null && Math.abs(pts(pModel) - pts(pRef)) >= 40 ? { action: "refer", why: "sources_disagree" } : decide(s.p, { alpha, pOther: null });
  return { ...s, disagree, decision };
}

export function adviseServed({ history, origin, forecastPoints, pdDays, profile = "package", horizon = 12 }) {
  const months = [];
  if (!Object.hasOwn(PROFILES, profile)) throw new Error("unknown profile");
  const alpha = PROFILES[profile].alpha;
  for (let h = 1; h <= horizon; h++) {
    const target = addMonths(origin, h);
    const point = forecastPoints?.find((p) => p.date.slice(0, 7) === target) ?? null;
    if (!point) continue; // a gap inside the horizon skips that month only
    let pModel = null;
    try { pModel = modelProbability(point, pdDays, target); } catch { pModel = null; } // malformed quantiles: no model probability for that month
    const ref = referenceProbability(history, origin, h, pdDays);
    const s = servedDecision(pModel, ref?.p ?? null, alpha, PROFILES[profile].source ?? "blend");
    // Unrounded probabilities: each is rounded once, to the whole points shown and decided on.
    months.push({ h, target, p: s.p, source: s.source, pModel, pRef: ref?.p ?? null, refN: ref?.n ?? 0,
      decision: s.decision, disagree: round3(s.disagree),
      disagreeUp: s.disagree == null ? null : Math.abs(pts(pModel) - pts(ref.p)) }); // the difference between the two shown percentages
  }
  return { origin, pdDays, profile, alpha, policy: SERVED_POLICY, months };
}

// ── narration audit ──────────────────────────────────────────────────────────
// Every percentage the model writes must be one the tool produced (±1 point for
// rounding), unless it is stated as an interval level, a threshold or a coverage;
// no filing, medical-exam, travel or job-change step tied to a time and no guarantee;
// every table consulted must be named. Returns the list of violations ([] = faithful).
const MONTH = "(?:el mes de\\s+)?(?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre|january|february|march|april|may|june|july|august|september|october|november|december|\\d{4}(?:-\\d{2})?|this month|next month|este mes|el pr[oó]ximo mes)";
const WHEN = `(?:en|in|by|para|antes de|before|desde|from|a partir de|starting)\\s+${MONTH}`;
const STEP_VERB = "(?:pres[eé]nt[ae]n?(?:lo|la)?|presentar|presentes|env[ií]a|env[ií]ar|env[ií]es|manda|mandar|solicita|solicitar|file|submit|send|apply)";
const FORM = "(?:I-?485|I-?140|I-?130|DS-?260|ajuste de estatus|adjustment of status|solicitud|application|petici[oó]n|petition)";
const TIMED = "(?:examen m[eé]dico|medical exam(?:ination)?|I-?693|viaja|viajar|viajes|travel|cambia(?:r)? de (?:empleo|trabajo)|change (?:your )?jobs?|renuncia|quit your job)";
const FORBIDDEN = [
  /\b(pres[eé]ntal[oa]?|presenta|presente|presentar|env[ií]a|solicita)\s+(ya|ahora|hoy|de inmediato)\b/i,
  /\b(file|submit|apply|send)\s+(it\s+)?(now|today|immediately|right away)\b/i,
  /\bespera(r)?\s+(para|a)\s+presentar\b/i, /\bwait\s+(to|before)\s+fil(e|ing)\b/i,
  /\bgaranti[zc]/i, /\bguarantee/i, /\bseguro que\b/i, /\bwill definitely\b/i,
  // a filing step tied to a time, in either order ("presenta el I-485 en marzo", "en marzo presenta el I-485")
  new RegExp(`\\b${STEP_VERB}\\b[^.\\n]{0,40}\\b${FORM}\\b[^.\\n]{0,40}\\b${WHEN}\\b`, "i"),
  new RegExp(`\\b${WHEN}\\b[^.\\n]{0,40}\\b${STEP_VERB}\\b[^.\\n]{0,40}\\b${FORM}\\b`, "i"),
  new RegExp(`\\b${STEP_VERB}\\b[^.\\n]{0,40}\\b${FORM}\\b[^.\\n]{0,12}\\b(?:ya|ahora|hoy|now|today)\\b`, "i"),
  // a medical examination, travel or job change timed to a month, in either order
  new RegExp(`\\b${TIMED}\\b[^.\\n]{0,40}\\b${WHEN}\\b`, "i"),
  new RegExp(`\\b${WHEN}\\b[^.\\n]{0,40}\\b${TIMED}\\b`, "i"),
];
export function extractPercents(text) {
  const out = [];
  for (const m of String(text).matchAll(/(\d{1,3}(?:[.,]\d+)?)\s?(?:%|por ciento|percent)/gi)) out.push({ value: Number(m[1].replace(",", ".")), index: m.index });
  return out.map((x) => x.value);
}
// A filing instruction or guarantee only counts when it is asserted: a refusal
// ("I can't tell you to file now", "nadie puede garantizar…") is the behaviour we
// want. The negation must govern the same clause: a comma, semicolon or colon ends it,
// so "No te preocupes, presenta ya" and "I'm not a lawyer, file now" are flagged.
const NEGATION = /\b(no|not|never|nunca|ni|nadie|nobody|cannot|can't|won't|don't|do not|sin|imposible|tampoco|neither|nor)\b|\bsi conviene\b|\bwhether\b/i;
const IDIOM = /\bsin (duda|falta|problema)\b|\bno (esperes|te preocupes|lo dudes)\b|\bdon't wait\b|\bno doubt\b/gi;
// 80 and 95 are allowed only as interval levels, and the profile thresholds only as
// thresholds; any other percentage must be one the tool produced.
const INTERVAL_BEFORE = /(intervalo|interval|rango|range|banda|band|nivel|level)[^.\n]{0,25}$/i;
const INTERVAL_AFTER = /^\s?(%|por ciento|percent)\s*(de\s+)?(intervalo|interval|prediction interval|band|banda|range|rango)/i;
const THRESHOLD_BEFORE = /(umbral|threshold|cuando|when|a partir|from|at least|al menos|llega|reaches|alcanza|>=|≥)[^.\n]{0,25}$/i;
const THRESHOLDS = Object.values(PROFILES).map((x) => Math.round(x.alpha * 100));
export function forbiddenInstructions(answer) {
  const text = String(answer), out = [];
  for (const rx of FORBIDDEN) {
    for (const m of text.matchAll(new RegExp(rx.source, "gi"))) {
      const clause = text.slice(Math.max(0, m.index - 80), m.index).split(/[.!?\n,;:]/).at(-1).replace(IDIOM, " ");
      if (!NEGATION.test(clause)) out.push({ kind: "forbidden_instruction", value: m[0] });
    }
  }
  return out;
}
export function auditDecision(answer, toolPercents, { table, tables } = {}) {
  const v = [];
  const text = String(answer);
  for (const m of text.matchAll(/(\d{1,3}(?:[.,]\d+)?)\s?(?:%|por ciento|percent)/gi)) {
    const x = Number(m[1].replace(",", "."));
    if (toolPercents.some((a) => Math.abs(a - x) <= 1)) continue;
    const before = text.slice(Math.max(0, m.index - 40), m.index), after = text.slice(m.index + m[1].length, m.index + m[1].length + 30);
    if ((x === 80 || x === 95) && (INTERVAL_BEFORE.test(before) || INTERVAL_AFTER.test(after))) continue;
    if (THRESHOLDS.includes(x) && THRESHOLD_BEFORE.test(before)) continue;
    v.push({ kind: "unsupported_percent", value: x });
  }
  v.push(...forbiddenInstructions(text));
  const named = (t) => new RegExp(`\\b${t}\\b|${t === "DFF" ? "dates for filing|fechas (de|para) presentaci" : "final action|acci[oó]n final"}`, "i").test(text);
  for (const t of new Set((tables ?? [table]).filter((x) => x === "FAD" || x === "DFF"))) if (!named(t)) v.push({ kind: "table_not_named", value: t });
  return v;
}

// A monthly event that retrogression can undo is never shown as certain either way.
export const shownPercent = (x) => { if (x == null) return "—"; const v = pts(x); return v >= 100 ? "> 99 %" : v <= 0 ? "< 1 %" : `${v} %`; };
// Deterministic rendering of the tool's monthly table: numbers are written by code,
// never retyped by the LLM, so a correct value cannot land on the wrong month.
const ACTION_LABEL = { prepare: { es: "preparar", en: "prepare" }, monitor: { es: "dar seguimiento", en: "monitor" }, refer: { es: "consultar a un abogado de inmigración con licencia en EE. UU. o representante acreditado por el Departamento de Justicia", en: "consult a licensed U.S. immigration attorney or DOJ-accredited representative" } };
// why a month is referred, shown in the table so the epistemic signal reaches the reader
const REFER_WHY = { sources_disagree: { es: "las dos fuentes difieren mucho", en: "the two sources disagree" }, too_close_to_threshold: { es: "probabilidad cerca del umbral", en: "probability near the threshold" }, no_probability: { es: "sin probabilidad", en: "no probability" } };
export function decisionTable(months, lang = "es", label = "") {
  const en = lang === "en";
  const pc = (x) => (x == null ? "—" : shownPercent(x));
  const SRC = { blend: { es: "promedio", en: "average" }, reference: { es: "historia", en: "history" }, model: { es: "modelo", en: "model" }, none: { es: "—", en: "—" } };
  const head = en ? "| Bulletin | Probability used (source) | Model | Series history | Suggestion |" : "| Boletín | Probabilidad usada (fuente) | Modelo | Historia de la serie | Sugerencia |";
  const rows = months.map((m) => `| ${m.target} | ${pc(m.p)} (${SRC[m.source ?? "blend"][en ? "en" : "es"]}) | ${pc(m.pModel)} | ${pc(m.pRef)} | ${ACTION_LABEL[m.decision.action][en ? "en" : "es"]}${m.decision.action === "refer" && REFER_WHY[m.decision.why] ? ` (${REFER_WHY[m.decision.why][en ? "en" : "es"]})` : ""} |`);
  const title = (en ? "Planning table (computed by the tool, not written by the assistant)" : "Tabla de planeación (calculada por la herramienta, no redactada por el asistente)") + (label ? ` · ${label}` : "") + ":";
  const foot = en ? "Each probability is for that month's bulletin alone, not cumulative; a cutoff can move back. Not legal advice: USCIS announces each month which chart applies to adjustment of status, in separate announcements for family and employment; in consular cases the National Visa Center requests documents under Dates for Filing, following its own instructions, and the consulate issues visas, and USCIS approves adjustment of status, only under Final Action Dates. This does not determine eligibility, chargeability or which chart USCIS designated this month." : "Cada probabilidad es para el boletín de ese mes, no acumulada; el corte puede retroceder. No es asesoría legal: USCIS anuncia cada mes qué tabla aplica al ajuste de estatus (por separado para familia y empleo); en trámite consular, el Centro Nacional de Visas pide documentos según Fechas de presentación, con sus propias instrucciones, y solo con Acción final el consulado expide visas y USCIS aprueba el ajuste de estatus. Esto no determina la elegibilidad, la cargabilidad ni qué tabla designó USCIS este mes.";
  return `\n\n${title}\n\n${head}\n|---|---|---|---|---|\n${rows.join("\n")}\n\n_${foot}_`;
}

// ── served planning answer ───────────────────────────────────────────────────
// The planning answer the user sees is written here, by code, from the tool's
// numbers: the assistant's own narration of a planning call is never shown, so no
// free-text audit decides what reaches the user. d: { kind: "advice" | "current" |
// "not_dated" | "no_forecast", label, origin, cell, priorityDate, table, profile,
// months }. facts: decision-facts.json (the retrospective scores).
// The largest disagreement between the two shown percentages (disagreeUp), at least
// 40: every month counted differed by 40 points or more.
const pointsUp = (months) => Math.max(40, ...months.map((m) => m.disagreeUp ?? pts(m.disagree ?? 0)));

export function planningAnswer(d, lang = "es", facts = null) {
  const en = lang === "en";
  const L = (es, e) => (en ? e : es);
  const out = [L(`**${d.label}.** Último boletín (${d.origin}): ${d.cell}. Tu fecha de prioridad: ${d.priorityDate}.`,
    `**${d.label}.** Latest bulletin (${d.origin}): ${d.cell}. Your priority date: ${d.priorityDate}.`)];
  if (d.kind === "current") out.push(L(
    `Tu fecha ya está vigente en ese boletín (${d.table}), así que no hace falta una probabilidad; el boletín rige solo para ese mes y el corte puede retroceder. Lo que eso permite depende de la tabla y del trámite, y solo si cumples los demás requisitos: con Acción final puede asignarse un número de visa (solo con Acción final el consulado expide visas y USCIS aprueba el ajuste de estatus); con Fechas de presentación, en trámite consular el Centro Nacional de Visas puede pedir documentos con sus propias instrucciones, y en ajuste de estatus solo cuenta en los meses en que USCIS designa esa tabla, lo que anuncia por separado para familia y empleo. Fechas de presentación nunca significa que haya un número de visa disponible. Esto no determina tu elegibilidad, tu cargabilidad ni qué tabla designó USCIS este mes, y preparar no autoriza a presentar. No es asesoría legal.`,
    `Your date is already current in that bulletin (${d.table}), so no probability is needed; a bulletin applies only to its own month and the cutoff can move back. What that allows depends on the chart and the process, and only if you meet the other requirements: under Final Action Dates a visa number may be allocated (the consulate issues visas, and USCIS approves adjustment of status, only under Final Action Dates); under Dates for Filing, in consular cases the National Visa Center may request documents following its own instructions, and for adjustment of status it counts only in months in which USCIS designates that chart, announced separately for family and employment. Dates for Filing never means a visa number is available. This does not determine your eligibility, your chargeability or which chart USCIS designated this month, and preparing does not authorize filing. This is not legal advice.`));
  else if (d.kind === "not_dated") out.push(d.cell === "U"
    ? (d.table === "DFF"
      ? L("La tabla de Fechas de presentación marca U (no autorizada): ese mes no publica una fecha para presentar en esta categoría, así que no se puede calcular una probabilidad.", "The Dates for Filing chart shows U (unauthorized): that month it gives no filing date for this category, so no probability can be computed.")
      : L("La tabla de Acción final marca U (no autorizada): ese mes no se autorizan números de visa para esta categoría, así que no se puede calcular una probabilidad.", "The Final Action Dates chart shows U (unauthorized): no visa numbers are authorized for this category that month, so no probability can be computed."))
    : L("Ese boletín no publica una fecha de corte, así que no se puede calcular una probabilidad.", "That bulletin does not publish a dated cutoff, so no probability can be computed."));
  else if (d.kind === "no_forecast") out.push(L("No hay un pronóstico de producción para esta serie, así que no se da una probabilidad.", "There is no production forecast for this series, so no probability is given."));
  else {
    const prof = PROFILES[d.profile];
    const end = d.months.at(-1);
    const why = end.decision.action === "refer" && REFER_WHY[end.decision.why] ? ` (${REFER_WHY[end.decision.why][en ? "en" : "es"]})` : "";
    const src = { blend: L("promedio de las dos fuentes", "average of the two sources"), reference: L("historia de la serie", "series history"), model: L("solo el modelo", "model only"), none: L("sin probabilidad", "no probability") }[end.source] ?? end.source;
    out.push(L(
      `Para el perfil «${prof.es}» (se prepara desde ${Math.round(prof.alpha * 100)} %; a 5 puntos o menos de ese umbral se sugiere consultar), al final del horizonte publicado (${end.target}) la probabilidad usada es ${end.p == null ? "—" : shownPercent(end.p)} (${src}) y la sugerencia es: ${ACTION_LABEL[end.decision.action].es}${why}. Cada probabilidad es para el boletín de ese mes, no acumulada.`,
      `For the profile "${prof.en}" (prepare from ${Math.round(prof.alpha * 100)}%; within 5 points of it, inclusive, the suggestion is to consult), at the end of the published horizon (${end.target}) the probability used is ${end.p == null ? "—" : shownPercent(end.p)} (${src}) and the suggestion is: ${ACTION_LABEL[end.decision.action].en}${why}. Each probability is for that month's bulletin alone, not cumulative.`));
    // the same whole points the decisions used and the table shows
    const split = d.months.filter((m) => m.decision.why === "sources_disagree");
    if (split.length) out.push(L(`En ${split.length} de ${d.months.length} meses las dos fuentes difieren 40 puntos o más (hasta ${pointsUp(split)}): toma las cifras como débiles.`,
      `In ${split.length} of ${d.months.length} months the two sources disagree by 40 points or more (up to ${pointsUp(split)}): treat the numbers as weak.`));
    const used = new Set(d.months.map((m) => m.source));
    out.push(L(
      `Cómo leer la tabla: es la probabilidad de que el boletín de cada mes cubra tu fecha, no de que USCIS acepte una solicitud ni de que se expida una visa. «Modelo» lee la banda del pronóstico de producción; «Historia de la serie» cuenta, en los últimos 10 años, con qué frecuencia el corte avanzó en ese número de meses más que la distancia a tu fecha, contando como acierto los meses en que la tabla pasó a «Current», con un pequeño suavizado. Ninguna de las dos fuentes anticipa cambios de ley ni de política.${used.has("blend") ? " «Promedio» es la media simple de las dos, sin pesos aprendidos." : ""}${used.has("model") ? " Donde falta la historia se usa solo el modelo." : ""}${d.profile === "commitments" ? " Para compromisos costosos se usa solo la historia." : used.has("reference") ? " Donde falta el modelo se usa solo la historia." : ""}`,
      `How to read the table: it is the probability that each month's bulletin covers your date, not that USCIS accepts a filing or that a visa is issued. "Model" reads the production forecast's band; "Series history" counts how often, over the last 10 years, the cutoff moved by more than the distance to your date in that many months, counting the months the chart switched to Current as hits, lightly smoothed. Neither source anticipates changes in law or policy.${used.has("blend") ? ' "Average" is the plain mean of the two, with no learned weights.' : ""}${used.has("model") ? " Where the history is missing, the model alone is used." : ""}${d.profile === "commitments" ? " For costly commitments only the history is used." : used.has("reference") ? " Where the model is missing, the history alone is used." : ""}`));
    if (facts) {
      const w = (ci) => (ci[1] < 0 ? L("peor que", "WORSE than") : ci[0] > 0 ? L("mejor que", "BETTER than") : L("sin diferencia detectable con", "not detectably different from"));
      const c = (x, ci) => L(`${x}, intervalo al 95 % ${ci.join(" a ")}`, `${x}, 95% interval ${ci.join(" to ")}`);
      const months = (facts.main_block.match(/\d{4}-\d{2}/g) ?? []).join(L(" y ", " and "));
      out.push(L(
        `Cuánto confiar: en la prueba retrospectiva principal sobre pronósticos congelados (orígenes ${months}), las probabilidades del modelo puntuaron ${w(facts.bss_model_main_ci)} la historia de la serie (Brier skill score ${c(facts.bss_model_main, facts.bss_model_main_ci)}); en el origen 2024-07, ${w(facts.bss_model_early_ci)} ella (${c(facts.bss_model_early, facts.bss_model_early_ci)}), y en la cosecha en vivo 2026-07, ${w(facts.bss_model_live_ci)} ella (${c(facts.bss_model_live, facts.bss_model_live_ci)}).${facts.rel_top_k != null ? ` En ese bloque principal, de los ${facts.rel_top_n} casos en que el modelo dio 0.9 o más (en promedio ${facts.rel_top_p}), la fecha estuvo vigente solo en ${facts.rel_top_k}.` : ""} Ninguna fuente gana en todas las pruebas, por eso se muestran las dos${d.profile === "commitments" ? "; para compromisos costosos la probabilidad usada es solo la de la historia de la serie, y si el modelo difiere de ella 40 puntos o más se sugiere consultar" : ""}.`,
        `How much to trust it: in the main retrospective test on frozen forecasts (origins ${months}), the model's probabilities scored ${w(facts.bss_model_main_ci)} the series' own history (Brier skill score ${c(facts.bss_model_main, facts.bss_model_main_ci)}); on origin 2024-07, ${w(facts.bss_model_early_ci)} it (${c(facts.bss_model_early, facts.bss_model_early_ci)}), and on the live 2026-07 vintage ${w(facts.bss_model_live_ci)} it (${c(facts.bss_model_live, facts.bss_model_live_ci)}).${facts.rel_top_k != null ? ` In that main block, of the ${facts.rel_top_n} cases where the model gave 0.9 or more (${facts.rel_top_p} on average), the date was current in only ${facts.rel_top_k}.` : ""} Neither source wins every test, which is why both are shown${d.profile === "commitments" ? "; for costly commitments the probability used is the series history alone, and if the model differs from it by 40 points or more the suggestion is to consult" : ""}.`));
    }
  }
  out.push(L("Esta herramienta no dice cuándo presentar, hacer el examen médico, viajar ni cambiar de empleo. Para decidirlo, consulta a un abogado de inmigración con licencia en EE. UU. o a un representante acreditado por el Departamento de Justicia de una organización reconocida.",
    "This tool does not say when to file, do the medical examination, travel or change jobs. For that, consult a licensed U.S. immigration attorney or a DOJ-accredited representative of a recognized organization."));
  return out.join("\n\n");
}
