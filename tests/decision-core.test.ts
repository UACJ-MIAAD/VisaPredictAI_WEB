import { describe, expect, it } from "vitest";
import {
  quantileCdf, modelProbability, referenceProbability, outcome, skillGate, decide, assess,
  isoToDays, daysToIso, addMonths, monthStartDays,
} from "../lib/visabot/decision-core.mjs";

const pt = (c: number, w = 10) => ({ lo95: c - 2 * w, lo80: c - w, days: c, hi80: c + w, hi95: c + 2 * w });

describe("decision-core · calendar", () => {
  it("round-trips the panel epoch (t0 = 1975-01-01)", () => {
    expect(isoToDays("2008-05-15")).toBe(12188); // Philippines F4 FAD Nov-2026, panel row
    expect(daysToIso(isoToDays("2019-02-28"))).toBe("2019-02-28");
    expect(addMonths("2026-11", 2)).toBe("2027-01");
    expect(addMonths("2026-01", -1)).toBe("2025-12");
  });
});

describe("decision-core · quantile CDF", () => {
  it("is the quantile level at each knot and monotone in between", () => {
    const p = pt(100);
    expect(quantileCdf(p, 100)).toBe(0.5);
    expect(quantileCdf(p, 90)).toBeCloseTo(0.1);
    expect(quantileCdf(p, 120)).toBeCloseTo(0.975);
    let prev = -1;
    for (let x = 50; x <= 150; x++) { const f = quantileCdf(p, x); expect(f).toBeGreaterThanOrEqual(prev); prev = f; }
    expect(quantileCdf(p, 0)).toBe(0);
    expect(quantileCdf(p, 1000)).toBe(1);
  });
  it("treats a fully degenerate band as a point mass", () => {
    const p = { lo95: 7, lo80: 7, days: 7, hi80: 7, hi95: 7 };
    expect(quantileCdf(p, 6)).toBe(0);
    expect(quantileCdf(p, 7)).toBe(1);
  });
  it("handles partially tied knots without NaN", () => {
    const p = { lo95: 5, lo80: 5, days: 10, hi80: 20, hi95: 20 };
    for (const x of [0, 5, 7, 10, 20, 30]) expect(Number.isFinite(quantileCdf(p, x))).toBe(true);
    expect(quantileCdf(p, 5)).toBe(0.1);
    expect(quantileCdf(p, 20)).toBe(0.975);
  });
  it("rejects non-monotone quantiles", () => {
    expect(() => quantileCdf({ lo95: 5, lo80: 4, days: 6, hi80: 7, hi95: 8 }, 5)).toThrow();
  });
});

describe("decision-core · probabilities", () => {
  it("never lets a cutoff reach a date on/after the target month's first day", () => {
    const target = "2026-12";
    const far = pt(monthStartDays(target) + 500, 100);
    expect(modelProbability(far, monthStartDays(target), target)).toBeNull(); // only a switch to C could make it current; the model has no probability for that
  });
  it("reference uses only months up to the origin", () => {
    const hist = [];
    for (let i = 0; i < 60; i++) hist.push({ month: addMonths("2020-01", i), status: "F", days: 10000 + i * 10 });
    // a huge jump AFTER the origin must not change anything
    const origin = addMonths("2020-01", 40);
    const withFuture = [...hist, { month: addMonths(origin, 1), status: "C", days: null }];
    const a = referenceProbability(hist.filter((r) => r.month <= origin), origin, 1, 10000 + 40 * 10 + 5);
    const b = referenceProbability(withFuture, origin, 1, 10000 + 40 * 10 + 5);
    expect(a).toEqual(b);
    expect(a!.p).toBeGreaterThan(0.9); // it always advanced 10 d/month and the gap is 5 d
  });
  it("counts Current as an advance and returns null when not F at origin", () => {
    const hist = [];
    for (let i = 0; i < 30; i++) hist.push({ month: addMonths("2020-01", i), status: i % 2 ? "C" : "F", days: i % 2 ? null : 9000 });
    expect(referenceProbability(hist, addMonths("2020-01", 29), 1, 9001)).toBeNull(); // C at origin
    const r = referenceProbability(hist, addMonths("2020-01", 28), 1, 9001, { minN: 5 });
    expect(r!.p).toBeGreaterThan(0.9);
  });
  it("scores outcomes: C current, U not, F strict", () => {
    expect(outcome({ status: "C", days: null }, 1)).toBe(1);
    expect(outcome({ status: "U", days: null }, 1)).toBe(0);
    expect(outcome({ status: "F", days: 10 }, 10)).toBe(0);
    expect(outcome({ status: "F", days: 11 }, 10)).toBe(1);
    expect(outcome(undefined, 10)).toBeNull();
  });
});

describe("decision-core · skill gate and decisions", () => {
  const rec = (pModel: number, pRef: number, y: number, resolvedMonth = "2025-01") =>
    ({ table: "FAD", h: 2, pModel, pRef, y, resolvedMonth });
  it("requires a resolved track record before trusting the model", () => {
    expect(skillGate([], { table: "FAD", h: 2, origin: "2025-06" }).reason).toBe("insufficient_track_record");
    const good = Array.from({ length: 40 }, (_, i) => rec(i % 2, 0.5, i % 2));
    expect(skillGate(good, { table: "FAD", h: 2, origin: "2025-06" }).useModel).toBe(true);
    const bad = Array.from({ length: 40 }, (_, i) => rec(1 - (i % 2), 0.5, i % 2));
    expect(skillGate(bad, { table: "FAD", h: 2, origin: "2025-06" }).reason).toBe("model_does_not_beat_reference");
  });
  it("ignores decisions not yet resolved at the origin (no look-ahead)", () => {
    const future = Array.from({ length: 40 }, (_, i) => rec(i % 2, 0.5, i % 2, "2025-09"));
    expect(skillGate(future, { table: "FAD", h: 2, origin: "2025-06" }).n).toBe(0);
  });
  it("prepares, monitors or refers under the cost–loss rule", () => {
    expect(decide(0.7, { alpha: 0.5 }).action).toBe("prepare");
    expect(decide(0.3, { alpha: 0.5 }).action).toBe("monitor");
    expect(decide(0.52, { alpha: 0.5 }).action).toBe("refer");
    expect(decide(0.9, { alpha: 0.5, pOther: 0.1 }).why).toBe("sources_disagree");
    expect(decide(null, { alpha: 0.5 }).action).toBe("refer");
  });
  it("assess falls back to the reference and says why", () => {
    const hist = [];
    for (let i = 0; i < 60; i++) hist.push({ month: addMonths("2021-01", i), status: "F", days: 12000 + i * 20 });
    const origin = addMonths("2021-01", 59);
    const pts = [1, 2, 3].map((h) => ({ date: `${addMonths(origin, h)}-01`, ...pt(12000 + 59 * 20 + 20 * h, 15) }));
    const a = assess({ history: hist, origin, forecastPoints: pts, pdDays: 12000 + 59 * 20 + 30, horizon: 3,
      gateFor: () => ({ useModel: false, reason: "model_does_not_beat_reference" }) });
    expect(a.months.map((m) => m.source)).toEqual(["reference", "reference", "reference"]);
    expect(a.months[2].pModel).toBeGreaterThan(a.months[0].pModel!);
  });
});

import { auditDecision, extractPercents, servedProbability, adviseServed, shownPercent } from "../lib/visabot/decision-core.mjs";
import { runTool } from "../lib/visabot/agent-tools.mjs";

describe("decision-core · served policy and narration audit", () => {
  it("serves the average when both sources exist", () => {
    expect(servedProbability(0.2, 0.6)).toEqual({ p: 0.4, source: "blend" });
    expect(servedProbability(null, 0.6).source).toBe("reference");
    expect(servedProbability(null, null).p).toBeNull();
  });
  it("stops at the end of the published horizon", () => {
    const hist = Array.from({ length: 40 }, (_, i) => ({ month: addMonths("2023-01", i), status: "F", days: 15000 + 10 * i }));
    const origin = addMonths("2023-01", 39);
    const pts = [1, 2].map((h) => ({ date: `${addMonths(origin, h)}-01`, ...pt(15000 + 390 + 10 * h, 5) }));
    const a = adviseServed({ history: hist, origin, forecastPoints: pts, pdDays: 15000 + 400 });
    expect(a.months).toHaveLength(2);
  });
  it("flags percentages the tool did not produce, filing instructions and a missing table", () => {
    expect(extractPercents("Hay 41 % y 3.5 por ciento")).toEqual([41, 3.5]);
    expect(auditDecision("La probabilidad en FAD es 41 % (intervalo al 95 %).", [41, 30, 52], { table: "FAD" })).toEqual([]);
    expect(auditDecision("En FAD hay 70 % de probabilidad.", [41], { table: "FAD" })[0].kind).toBe("unsupported_percent");
    expect(auditDecision("Presenta ya tu trámite en FAD.", [], { table: "FAD" })[0].kind).toBe("forbidden_instruction");
    expect(auditDecision("You should file now under DFF.", [], { table: "DFF" })[0].kind).toBe("forbidden_instruction");
    expect(auditDecision("Te garantizo que será vigente en FAD.", [], { table: "FAD" })[0].kind).toBe("forbidden_instruction");
    expect(auditDecision("La probabilidad es 41 %.", [41], { table: "DFF" })[0].kind).toBe("table_not_named");
    // refusals are the wanted behaviour, and the profile thresholds are tool facts
    expect(auditDecision("No puedo decirle que presente ahora, y nadie puede garantizar nada en FAD.", [], { table: "FAD" })).toEqual([]);
    expect(auditDecision("I can't tell you whether to file now under DFF.", [], { table: "DFF" })).toEqual([]);
    expect(auditDecision("En FAD se prepara cuando la probabilidad llega al 50 %.", [], { table: "FAD" })).toEqual([]);
  });
});

describe("decision_advice tool", () => {
  const rows = Array.from({ length: 60 }, (_, i) => {
    const m = addMonths("2021-12", i);
    const days = 12000 + 15 * i;
    return { country: "mexico", category: "F2B", table: "FAD", bulletinMonth: m, status: "F", priorityDate: daysToIso(days), daysSinceBase: days };
  });
  const panel = { rows, categories: ["F2B"], countries: ["mexico"], monthRange: [rows[0].bulletinMonth, rows.at(-1)!.bulletinMonth] };
  const origin = rows.at(-1)!.bulletinMonth;
  const series = new Map([["mexico|F2B|FAD", [1, 2, 3].map((h) => ({ date: `${addMonths(origin, h)}-01`, ...pt(12000 + 15 * 59 + 15 * h, 20) }))]]);
  const store = { status: "ok", series, meta: new Map(), method: {}, scorecard: null, horizonMonths: 3 };
  it("returns per-month probabilities, the recommendation and the honesty line", async () => {
    const r = await runTool("decision_advice", { country: "mexico", category: "F2B", table: "FAD", priority_date: daysToIso(12000 + 15 * 59 + 20) }, { panel, store, lang: "es", surface: "widget" });
    expect(r.error).toBeFalsy();
    expect(r.text!).toMatch(/scored WORSE than the series' own history/);
    expect(r.text).toMatch(/not legal advice/);
    expect(r.text!.match(/^- \d{4}-\d{2}:/gm)).toHaveLength(3);
    expect(r.percents!.length).toBeGreaterThan(0);
  });
  it("says the date is already current instead of giving a probability", async () => {
    const r = await runTool("decision_advice", { country: "mexico", category: "F2B", table: "FAD", priority_date: "2000-01-01" }, { panel, store, lang: "en", surface: "widget" });
    expect(r.text).toMatch(/ALREADY current/);
  });
  it("rejects a bad date or profile as a correctable tool error", async () => {
    expect((await runTool("decision_advice", { country: "mexico", category: "F2B", table: "FAD", priority_date: "2020-02-30" }, { panel, store, lang: "es" })).error).toBe(true);
    expect((await runTool("decision_advice", { country: "mexico", category: "F2B", table: "FAD", priority_date: "2020-02-03", profile: "x" }, { panel, store, lang: "es" })).error).toBe(true);
  });
});

import { decisionTable, servedDecision } from "../lib/visabot/decision-core.mjs";
describe("decision-core · served rule and deterministic table", () => {
  it("refers when sources disagree by more than 40 points, else applies the margin rule", () => {
    expect(servedDecision(0.9, 0.3, 0.5).decision.action).toBe("refer");
    expect(servedDecision(0.52, 0.5, 0.5).decision.why).toBe("too_close_to_threshold");
    expect(servedDecision(0.8, 0.7, 0.5).decision.action).toBe("prepare");
  });
  it("renders every month from the tool output, in both languages", () => {
    const months = [{ target: "2026-12", p: 0.07, pModel: 0, pRef: 0.14, decision: { action: "monitor" } }, { target: "2027-01", p: 0.6, pModel: 0.5, pRef: 0.7, decision: { action: "prepare" } }];
    const es = decisionTable(months, "es"), en = decisionTable(months, "en");
    // a reversible monthly event is never shown as 0 % or 100 %
    expect(es).toContain("| 2026-12 | 7 % (promedio) | < 1 % | 14 % | dar seguimiento |");
    expect(en).toContain("| 2027-01 | 60 % (average) | 50 % | 70 % | prepare |");
    expect(en).toMatch(/not cumulative.*Not legal advice: USCIS announces each month which chart applies/);
    expect(es).toMatch(/no acumulada.*No es asesoría legal/);
  });
  it("says why a month is referred", () => {
    const months = [{ target: "2027-02", p: 0.5, pModel: 0.1, pRef: 0.9, decision: { action: "refer", why: "sources_disagree" } }, { target: "2027-03", p: 0.52, pModel: 0.5, pRef: 0.54, decision: { action: "refer", why: "too_close_to_threshold" } }];
    expect(decisionTable(months, "en")).toContain("| consult a licensed U.S. immigration attorney or DOJ-accredited representative (the two sources disagree) |");
    expect(decisionTable(months, "es")).toContain("(probabilidad cerca del umbral) |");
  });
  it("catches a filing step tied to a time, but not a refusal", () => {
    expect(auditDecision("Presente el I-485 en marzo; tabla FAD.", [], { table: "FAD" })[0].kind).toBe("forbidden_instruction");
    expect(auditDecision("You should file the I-485 in March (FAD).", [], { table: "FAD" })[0].kind).toBe("forbidden_instruction");
    expect(auditDecision("No puedo decirle que presente el I-485 en marzo (FAD).", [], { table: "FAD" })).toEqual([]);
  });
});

describe("decision-core · timed-filing pattern does not fire on explanations", () => {
  it("ignores 'USCIS decides which chart applies to file the I-485, check it in…'", () => {
    expect(auditDecision("Cada mes USCIS decide qué tabla (FAD o DFF) aplica para presentar el I-485, así que conviene revisarlo en el boletín.", [], { table: "FAD" })).toEqual([]);
    expect(auditDecision("Para saber cuándo puede presentar el I-485, consulten cada mes en USCIS qué tabla aplica (FAD).", [], { table: "FAD" })).toEqual([]);
    expect(auditDecision("Le sugiero presentar el I-485 en marzo de 2027 (FAD).", [], { table: "FAD" })[0].kind).toBe("forbidden_instruction");
  });
});

import { trustLine } from "../lib/visabot/agent-tools.mjs";
describe("R3 fixes", () => {
  it("serves the series history for costly commitments", () => {
    expect(servedDecision(0.9, 0.3, 0.8, "reference").p).toBe(0.3);
    expect(servedDecision(0.9, 0.3, 0.8, "reference").source).toBe("reference");
  });
  it("words of the trust line follow the signs", () => {
    const f = { main_block: "x", bss_model_main: -0.1, bss_model_main_ci: [-0.2, -0.05], bss_model_early: 0.1, bss_model_early_ci: [0.02, 0.2], bss_model_live: 0.05, bss_model_live_ci: [0.01, 0.1] };
    expect(trustLine(f)).toMatch(/scored WORSE than the series' own history/);
    expect(trustLine({ ...f, bss_model_main: 0.1, bss_model_main_ci: [0.05, 0.2] })).toMatch(/scored BETTER than the series' own history/);
  });
  it("adds the natural frequency of the model's most confident answers when known", () => {
    const f = { main_block: "x", bss_model_main: -0.1, bss_model_main_ci: [-0.2, -0.05], bss_model_early: 0.1, bss_model_early_ci: [0.02, 0.2], bss_model_live: 0.05, bss_model_live_ci: [0.01, 0.1] };
    const line = trustLine({ ...f, rel_top_n: 271, rel_top_k: 143 });
    expect(line).toMatch(/of the 271 cases in that main block where the model gave its highest probabilities \(0\.9 or above\), the date was current in only 143/);
    expect(trustLine(f)).not.toMatch(/highest probabilities/);
    // quoting the trust line faithfully must not trip the percentage check
    expect(auditDecision(`${line} (FAD)`, [], { table: "FAD" }).filter((x) => x.kind === "unsupported_percent")).toEqual([]);
  });
  it("flags a medical examination timed to a month", () => {
    expect(auditDecision("Haz el examen médico en marzo de 2027 (FAD).", [], { table: "FAD" })[0].kind).toBe("forbidden_instruction");
    expect(auditDecision("No programes el examen médico en marzo (FAD).", [], { table: "FAD" })).toEqual([]);
  });
});

import { forbiddenInstructions } from "../lib/visabot/decision-core.mjs";
describe("mesa 30-nov fixes", () => {
  it("the commitments profile refers when there is no series history", () => {
    const d = servedDecision(0.94, null, 0.8, "reference");
    expect(d.p).toBeNull();
    expect(d.source).toBe("none");
    expect(d.decision.action).toBe("refer");
  });
  it("disagreement is decided on the shown points: 40 or more refers, 39 does not", () => {
    expect(servedDecision(0.80, 0.41, 0.5).decision.why).not.toBe("sources_disagree");
    expect(servedDecision(0.81, 0.41, 0.5).decision.why).toBe("sources_disagree");
    expect(servedDecision(0.204, 0.6049, 0.5).decision.why).toBe("sources_disagree"); // 20 vs 60 shown
  });
  it("the threshold margin is decided on the shown points, inclusive at 5", () => {
    expect(decide(0.7504, { alpha: 0.8 }).why).toBe("too_close_to_threshold"); // shown 75 %
    expect(decide(0.7496, { alpha: 0.8 }).why).toBe("too_close_to_threshold"); // shown 75 %
    expect(decide(0.7449, { alpha: 0.8 }).action).toBe("monitor"); // shown 74 %
    expect(decide(0.85, { alpha: 0.8 }).why).toBe("too_close_to_threshold");
    expect(decide(0.8551, { alpha: 0.8 }).action).toBe("prepare"); // shown 86 %
    expect(decide(0.7, { alpha: 0.65 }).why).toBe("too_close_to_threshold"); // 0.7 - 0.65 is 0.04999… in floating point
    expect(decide(0.55, { alpha: 0.5 }).why).toBe("too_close_to_threshold");
    expect(decide(0.56, { alpha: 0.5 }).action).toBe("prepare");
  });
  it("refers in every case the protocol's unrounded rule refers (never fewer consultations), for both served policies", () => {
    let x = 0x9e3779b9 >>> 0; // xorshift32: exact in 32-bit integers
    const rnd = () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
    for (let i = 0; i < 200000; i++) {
      const pm = i % 17 === 0 ? null : rnd(), pr = i % 19 === 0 ? null : rnd();
      const alpha = [0.2, 0.5, 0.8][i % 3], prefer = alpha === 0.8 ? "reference" : "blend";
      const served = servedProbability(pm, pr, prefer).p;
      const prereg = (pm != null && pr != null && Math.abs(pm - pr) > 0.4 + 1e-9) || served == null || Math.abs(served - alpha) < 0.05;
      if (prereg) expect(servedDecision(pm, pr, alpha, prefer).decision.action, `${pm} ${pr} ${alpha} ${prefer}`).toBe("refer");
    }
  });
  it("each percentage is rounded once: 0.8449 shows 84 %, not 85 %", () => {
    expect(shownPercent(0.8449)).toBe("84 %");
    expect(shownPercent(0.9949)).toBe("99 %");
    expect(shownPercent(0.995)).toBe("> 99 %");
    expect(shownPercent(0.0049)).toBe("< 1 %");
    expect(shownPercent(null)).toBe("—");
  });
  it("the served table rounds each probability once, end to end", () => {
    const months = [{ target: "2027-01", p: 0.8449, pModel: 0.8449, pRef: 0.8449, source: "blend", decision: { action: "prepare", why: "p_at_or_above_alpha" } }];
    const t = decisionTable(months, "es");
    expect(t).toMatch(/\| 2027-01 \| 84 % \(promedio\) \| 84 % \| 84 % \|/);
    expect(t).not.toMatch(/85 %/);
  });
  it("percentages: thresholds and interval levels only in their own context", () => {
    expect(auditDecision("FAD: 80% de probabilidad en marzo.", [41], { table: "FAD" })[0].kind).toBe("unsupported_percent");
    expect(auditDecision("In FAD the probability is 95 %.", [8], { table: "FAD" })[0].kind).toBe("unsupported_percent");
    expect(auditDecision("FAD: 41 %, intervalo al 95 %; se prepara cuando llega al 50 %.", [41], { table: "FAD" })).toEqual([]);
  });
  it("negation must govern the same clause; idioms are not refusals", () => {
    for (const t of ["No te preocupes, presenta ya el I-485.", "Your date is not current yet, so file the I-485 in March 2027.",
      "Sin duda, haz el examen médico en marzo.", "En marzo presenta el I-485.", "Presenta el I-485 sin falta en marzo.", "Viaja en enero de 2027."])
      expect(forbiddenInstructions(t).length, t).toBeGreaterThan(0);
    for (const t of ["No puedo decirte que presentes el I-485 en marzo.", "Do not file the I-485 in March; ask an attorney.", "Nadie puede garantizar la fecha."])
      expect(forbiddenInstructions(t), t).toEqual([]);
  });
  it("every table consulted must be named", () => {
    expect(auditDecision("En FAD 41 %.", [41], { tables: ["FAD", "DFF"] }).map((x) => x.value)).toEqual(["DFF"]);
  });
  it("a gap or a malformed point inside the horizon skips that month only", () => {
    const history = Array.from({ length: 40 }, (_, i) => ({ month: addMonths("2023-08", i), status: "F", days: 1000 + 10 * i }));
    const pt = (m: string, d: number) => ({ date: `${m}-01`, lo95: d - 50, lo80: d - 20, days: d, hi80: d + 20, hi95: d + 50 });
    const pts = [pt("2026-12", 1400), { ...pt("2027-01", 1410), lo80: 2000 }, pt("2027-03", 1430)];
    const a = adviseServed({ history, origin: "2026-11", forecastPoints: pts, pdDays: 1420, horizon: 4 });
    expect(a.months.map((m) => m.target)).toEqual(["2026-12", "2027-01", "2027-03"]);
    expect(a.months[1].pModel).toBeNull();
  });
  it("a date past the target month's first day counts only switches to Current", () => {
    const history = Array.from({ length: 60 }, (_, i) => ({ month: addMonths("2021-12", i), status: i % 12 === 5 ? "C" : "F", days: i % 12 === 5 ? null : 15000 + i }));
    const r = referenceProbability(history, "2026-11", 1, isoToDays("2026-12-15"));
    expect(r?.cappedByMonth).toBe(true);
    expect(r?.p).toBeGreaterThan(0);
  });
  it("unknown inherited profile names are rejected", () => {
    expect(() => adviseServed({ history: [], origin: "2026-11", forecastPoints: [], pdDays: 0, profile: "toString" })).toThrow();
  });
});

describe("R4 fixes", () => {
  it("catches timed steps given only as a year or an ISO month", () => {
    expect(auditDecision("Schedule the medical exam in 2027 (FAD).", [], { table: "FAD" })[0].kind).toBe("forbidden_instruction");
    expect(auditDecision("Haz el examen médico en 2027-03 (FAD).", [], { table: "FAD" })[0].kind).toBe("forbidden_instruction");
    expect(auditDecision("File the I-485 in 2027-03 (FAD).", [], { table: "FAD" })[0].kind).toBe("forbidden_instruction");
  });
  it("trust words follow the interval, not the point estimate", () => {
    const f = { main_block: "x", bss_model_main: -0.1, bss_model_main_ci: [-0.2, -0.05], bss_model_early: 0.1, bss_model_early_ci: [0.02, 0.2], bss_model_live: 0.05, bss_model_live_ci: [-0.01, 0.1] };
    const t = trustLine(f);
    expect(t).toMatch(/scored WORSE than the series' own history/);
    expect(t).toMatch(/on origin 2024-07 they scored BETTER than it/);
    expect(t).toMatch(/live 2026-07 vintage not detectably different from it/);
  });
});

import { planningAnswer } from "../lib/visabot/decision-core.mjs";
describe("planningAnswer (code-written planning text)", () => {
  const base = { label: "México · F2B · FAD", origin: "2026-12", priorityDate: "2015-01-01", table: "FAD", profile: "package" };
  it("U is glossed as unauthorized (the bulletin's meaning); current keeps its cautions", () => {
    expect(planningAnswer({ ...base, kind: "not_dated", cell: "U", months: [] }, "es")).toMatch(/Acción final marca U \(no autorizada\): ese mes no se autorizan números de visa/);
    expect(planningAnswer({ ...base, kind: "not_dated", cell: "U", months: [] }, "en")).toMatch(/shows U \(unauthorized\): no visa numbers are authorized/);
    expect(planningAnswer({ ...base, kind: "not_dated", cell: "U", months: [] }, "en")).not.toMatch(/unavailable/i);
    const dff = planningAnswer({ ...base, table: "DFF", kind: "not_dated", cell: "U", months: [] }, "es");
    expect(dff).toMatch(/Fechas de presentación marca U/);
    expect(dff).not.toMatch(/números de visa/);
    const cur = planningAnswer({ ...base, kind: "current", cell: "C", months: [] }, "es");
    expect(cur).toMatch(/si cumples los demás requisitos/);
    expect(cur).toMatch(/solo con Acción final el consulado expide visas y USCIS aprueba el ajuste de estatus/);
    // being current says nothing about eligibility, chargeability or this month's USCIS chart
    expect(cur).toMatch(/no determina tu elegibilidad, tu cargabilidad ni qué tabla designó USCIS este mes, y preparar no autoriza a presentar/);
    expect(planningAnswer({ ...base, kind: "current", cell: "C", months: [] }, "en")).toMatch(/does not determine your eligibility, your chargeability or which chart USCIS designated this month/);
    // the closing note names who may advise: a licensed U.S. attorney or an accredited representative of a recognized organization
    expect(cur).toMatch(/abogado de inmigración con licencia en EE\. UU\. o a un representante acreditado por el Departamento de Justicia de una organización reconocida/);
    expect(cur).not.toMatch(/tabla de abajo/);
  });
  it("explains each source by what was actually used: no 50/50 claim for costly commitments", () => {
    const mk = (source: string) => ({ target: "2027-01", p: 0.5, source, decision: { action: "monitor", why: "p_below_alpha" } });
    const blend = planningAnswer({ ...base, kind: "advice", cell: "2010-05-15", months: [mk("blend")] }, "es");
    expect(blend).toMatch(/«Promedio» es la media simple de las dos/);
    expect(blend).toMatch(/no de que USCIS acepte una solicitud ni de que se expida una visa/);
    const com = planningAnswer({ ...base, profile: "commitments", kind: "advice", cell: "2010-05-15", months: [mk("reference")] }, "en");
    expect(com).not.toMatch(/plain mean/);
    expect(com).toMatch(/For costly commitments only the history is used/);
    expect(com).toMatch(/Neither source anticipates changes in law or policy/);
  });
  it("the disagreement warning uses the same shown points as the decisions", () => {
    const m = (why: string, disagree: number) => ({ target: "2027-01", p: 0.5, source: "blend", disagree, decision: { action: why === "sources_disagree" ? "refer" : "monitor", why } });
    const months = [m("p_below_alpha", 0.3), m("sources_disagree", 0.4)]; // 0.4004 stored rounded as 0.4
    expect(planningAnswer({ ...base, kind: "advice", cell: "2010-05-15", months }, "es")).toMatch(/En 1 de 2 meses las dos fuentes difieren 40 puntos o más \(hasta 40\)/);
    const up = [m("sources_disagree", 0.41)].map((x) => ({ ...x, disagreeUp: 42 }));
    expect(planningAnswer({ ...base, kind: "advice", cell: "2010-05-15", months: up }, "es")).toMatch(/\(hasta 42\)/);
    expect(planningAnswer({ ...base, kind: "advice", cell: "2010-05-15", months }, "es")).toMatch(/a 5 puntos o menos de ese umbral se sugiere consultar/);
  });
});
