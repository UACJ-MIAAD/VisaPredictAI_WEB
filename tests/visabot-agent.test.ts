// VisaBot agent (lib/visabot/agent.mjs + agent-tools.mjs, wired in
// netlify/functions/chat.mjs). Contracts:
//   (1) tools answer from the committed release fixture with exact ISO facts —
//       the Mexico F4 cutoff the old pipeline misread as China's 2012-10-22;
//   (2) the handler runs the loop: tool_use → tool_result in the next request,
//       {t:"status"} and {t:"source"} frames as tools run, then the answer;
//   (3) show_chart reaches the console as {t:"chart"} and does not exist on the widget;
//   (4) a full date the model writes that nothing it read contains is flagged;
//   (5) bad tool input comes back as is_error, never a crash;
//   (6) close to the 60 s streaming cap the last turn cannot call tools;
//   (7) static rules (cacheable) + per-release catalog from verified data.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import handler from "../netlify/functions/chat.mjs";
import { resetSyntheticData } from "../lib/visabot/synthetic-context.mjs";
import { runTool, auditDates, extractDates, toolDefinitions, paceFacts } from "../lib/visabot/agent-tools.mjs";
import { agentSystem } from "../lib/visabot/agent.mjs";
import { buildPanel } from "@/lib/data/panel-core";
import { parseForecastStore } from "@/lib/data/forecasts-core.mjs";
import { anthropicSSE, sseResponse, type MockTurn } from "./anthropic-sse";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const dataFile = (name: string) => readFileSync(join(root, "public", "data", name));
const panel = buildPanel(String(dataFile("visa_panel_long.csv")));
const store = parseForecastStore(String(dataFile("forecasts.csv")), JSON.parse(String(dataFile("forecasts_meta.json"))), JSON.parse(String(dataFile("forecast_scorecard.json"))));
const latest = panel.monthRange[1];
const row = (c: string, cat: string, t: string, m = latest) =>
  panel.rows.find((r) => r.country === c && r.category === cat && r.table === t && r.bulletinMonth === m)!;
const ctx = (surface = "console") => ({ panel, store, lang: "es" as const, surface });

describe("agent tools over the release fixture", () => {
  it("get_series gives Mexico's own F4 cutoff, never another column", async () => {
    const r = await runTool("get_series", { country: "mexico", category: "F4", table: "FAD" }, ctx());
    const mx = row("mexico", "F4", "FAD");
    const cn = row("china", "F4", "FAD");
    expect(r.error).toBeUndefined();
    expect(r.text).toContain(`Latest bulletin ${latest}: ${mx.priorityDate}`);
    if (cn.priorityDate !== mx.priorityDate) expect(r.text).not.toContain(`Latest bulletin ${latest}: ${cn.priorityDate}`);
    expect(r.text).toMatch(/Historical pace \(descriptive, not a forecast\)/);
  });

  it("get_forecast lists every horizon month with ISO bands and states nothing exists after it", async () => {
    const r = await runTool("get_forecast", { country: "mexico", category: "F4", table: "FAD" }, ctx());
    const months = (r.text.match(/^- \d{4}-\d{2}: central \d{4}-\d{2}-\d{2} · 80% \[\d{4}-\d{2}-\d{2}, \d{4}-\d{2}-\d{2}\] · 95% \[/gm) ?? []).length;
    expect(months).toBe(store.horizonMonths);
    expect(r.text).toMatch(/No projection exists after \d{4}-\d{2}\./);
    expect(r.text).not.toMatch(/\b\d{4}\.\d+\b/); // never decimal years
  });

  it("check_priority_date: before / equal / after follow the strict-earlier rule", async () => {
    const cut = row("mexico", "F2B", "FAD").priorityDate!;
    const shift = (d: string, k: number) => new Date(Date.parse(d + "T00:00:00Z") + k * 86400000).toISOString().slice(0, 10);
    const res = async (pd: string) => (await runTool("check_priority_date", { country: "mexico", category: "F2B", table: "FAD", priority_date: pd }, ctx())).text;
    expect(await res(shift(cut, -1))).toMatch(/YA ES ANTERIOR/);
    expect(await res(cut)).toMatch(/IGUAL AL CORTE/);
    const after = await res(shift(cut, 3650));
    expect(after).toMatch(/AÚN NO ALCANZA/);
    expect(after).toMatch(/Gap between the user's date and the latest dated cutoff/);
  });

  it("check_priority_date returns the priority card descriptor and rejects impossible dates", async () => {
    const ok = await runTool("check_priority_date", { country: "mexico", category: "F2B", table: "FAD", priority_date: "2010-03-01" }, ctx());
    expect(ok.chart).toEqual({ kind: "priority_check", country: "mexico", category: "F2B", table: "FAD", priority_date: "2010-03-01", result: "before", cutoff: "2010-05-15" });
    const bad = await runTool("check_priority_date", { country: "mexico", category: "F2B", table: "FAD", priority_date: "2010-02-30" }, ctx());
    expect(bad.error).toBe(true);
  });

  it("compare_countries carries both countries' real cutoffs", async () => {
    const r = await runTool("compare_countries", { countries: ["mexico", "india"], category: "F4", table: "FAD" }, ctx());
    expect(r.text).toContain(row("mexico", "F4", "FAD").priorityDate);
    expect(r.text).toContain(row("india", "F4", "FAD").priorityDate);
  });

  it("unknown inputs and tools become correctable errors; show_chart is console-only", async () => {
    expect((await runTool("get_series", { country: "peru", category: "F4", table: "FAD" }, ctx())).text).toMatch(/unknown country "peru"/);
    expect((await runTool("get_series", { country: "mexico", category: "F9", table: "FAD" }, ctx())).text).toMatch(/unknown category/);
    expect((await runTool("rm_rf", {}, ctx())).error).toBe(true);
    expect((await runTool("show_chart", { kind: "forecast", country: "mexico", category: "F4", table: "FAD" }, ctx("widget"))).error).toBe(true);
    expect(toolDefinitions("widget").map((t: { name: string }) => t.name)).not.toContain("show_chart");
    expect(toolDefinitions("console").map((t: { name: string }) => t.name)).toContain("show_chart");
  });

  it("paceFacts measures advance between dated rows only", () => {
    const rows = panel.rows.filter((r) => r.country === "mexico" && r.category === "F4" && r.table === "FAD").sort((a, b) => a.bulletinMonth.localeCompare(b.bulletinMonth));
    const p = paceFacts(rows)!;
    expect(p.last.cutoff).toBe(row("mexico", "F4", "FAD").priorityDate);
    expect(p.windows.map((w: { months: number }) => w.months)).toEqual([12, 60, 120]);
  });
});

describe("date audit", () => {
  it("normalizes ISO, Spanish, English and bulletin spellings", () => {
    expect(extractDates("22 de abril de 2001, April 22, 2001, 22 abr. 2001, 22APR01 y 2001-04-22")).toEqual(["2001-04-22"]);
    expect(extractDates("15 de marzo del 2010")).toEqual(["2010-03-15"]);
  });
  it("flags only dates absent from what the model read", () => {
    expect(auditDates("El corte es 22 octubre 2012; antes, 22 de abril de 2001.", ["cutoff 2001-04-22"])).toEqual(["2012-10-22"]);
    expect(auditDates("Corte vigente: 22 de abril de 2001.", ["Latest bulletin: 2001-04-22"])).toEqual([]);
  });
});

describe("agent prompt", () => {
  it("rules are static and cacheable; the catalog carries verified per-release facts", () => {
    const cat = { firstMonth: "2001-12", latestMonth: latest, categories: ["F1", "F4"], horizon: 12 };
    const es = agentSystem({ lang: "es", surface: "console", catalog: cat });
    const en = agentSystem({ lang: "en", surface: "widget", catalog: cat });
    expect(es[0].text).toBe(en[0].text); // identical bytes → shared prompt cache
    expect(es[1].cache_control).toEqual({ type: "ephemeral" });
    expect(es[1].text).toContain(`latest published bulletin: ${latest}`);
    expect(es[1].text).toContain("Production forecast horizon: 12 months");
    expect(es[1].text).toMatch(/show_chart/);
    expect(en[1].text).toMatch(/cannot display charts/);
    expect(es[0].text).toMatch(/prediction intervals/);
    expect(es[0].text).toMatch(/Never call them confidence intervals/);
    expect(es[0].text).toMatch(/Never give or imply a date, month or year beyond the horizon/);
    expect(es[0].text).toMatch(/strictly EARLIER/);
    expect(es[0].text).toMatch(/No emojis/);
    expect(es[0].text).toMatch(/Never write program code/);
  });
});

// ── handler loop ────────────────────────────────────────────────────────────
let ip = 0;
const mkReq = (body: unknown) =>
  new Request("https://visapredictai.com/.netlify/functions/chat", {
    method: "POST",
    headers: { origin: "http://localhost:3000", "content-type": "application/json", "x-nf-client-connection-ip": `10.7.0.${++ip}` },
    body: JSON.stringify(body),
  });
const frames = (sse: string) => sse.split("\n\n").map((e) => e.replace(/^data: /, "")).filter((p) => p.startsWith("{")).map((p) => JSON.parse(p));

describe("chat handler — agent loop", () => {
  let bodies: Record<string, unknown>[];
  const script = (turns: MockTurn[]) => {
    let i = 0;
    vi.stubGlobal("fetch", vi.fn(async (url: string | URL, init?: RequestInit) => {
      const u = String(url);
      if (u.startsWith("https://api.anthropic.com")) {
        bodies.push(JSON.parse(String(init?.body)));
        return sseResponse(anthropicSSE(turns[Math.min(i++, turns.length - 1)]));
      }
      if (u.startsWith("https://cdn.test/data/")) {
        const buf = dataFile(u.replace("https://cdn.test/data/", ""));
        return { ok: true, arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) } as never;
      }
      throw new Error(`unexpected fetch ${u}`);
    }));
  };
  beforeEach(() => {
    process.env.ANTHROPIC_API_KEY = "test-key";
    process.env.VISABOT_DATA_BASE = "https://cdn.test";
    bodies = [];
    resetSyntheticData();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.VISABOT_TOOL_BUDGET_MS;
    resetSyntheticData();
  });

  it("tool_use → verified tool_result → cited answer, with status and source frames", async () => {
    const mx = row("mexico", "F4", "FAD").priorityDate!;
    script([
      { tools: [{ id: "tu_1", name: "get_forecast", input: { country: "mexico", category: "F4", table: "FAD" } }] },
      { text: [`El corte vigente de México F4 es ${mx} [1].`] },
    ]);
    const out = frames(await (await handler(mkReq({ lang: "es", query: "¿cuándo avanza México F4?", surface: "console" }))).text());
    expect(bodies).toHaveLength(2);
    const toolResult = JSON.stringify((bodies[1].messages as { role: string; content: unknown }[]).at(-1));
    expect(toolResult).toContain("tool_result");
    expect(toolResult).toContain(mx);
    const status = out.find((f) => f.t === "status");
    expect(status.text).toMatch(/pronóstico de México · F4 · FAD/);
    const src = out.find((f) => f.t === "source").source;
    expect(src.n).toBe(1);
    expect(src.url).toBe("/datos-historicos/#pronostico");
    expect(src.text).toContain(mx);
    const answer = out.filter((f) => f.t === "delta").map((f) => f.text).join("");
    expect(answer).toContain(mx);
    expect(answer).not.toMatch(/no pude confirmar/);
    expect(out.at(-1)).toEqual({ t: "done" });
    // request shape: adaptive thinking, effort, tools, cached catalog
    expect(bodies[0].thinking).toEqual({ type: "adaptive" });
    expect((bodies[0].output_config as { effort: string }).effort).toBe("low");
    expect((bodies[0].system as { cache_control?: unknown }[])[1].cache_control).toEqual({ type: "ephemeral" });
  });

  it("an invented full date is flagged in the answer itself", async () => {
    script([
      { tools: [{ id: "tu_1", name: "get_series", input: { country: "mexico", category: "F4", table: "FAD" } }] },
      { text: ["El corte de México F4 es el 22 de octubre de 2099 [1]."] },
    ]);
    const answer = frames(await (await handler(mkReq({ lang: "es", query: "corte México F4" }))).text())
      .filter((f) => f.t === "delta").map((f) => f.text).join("");
    expect(answer).toMatch(/no pude confirmar estas fechas en los datos consultados: 2099-10-22/);
  });

  it("the user's own priority date is not flagged; the priority card reaches the console", async () => {
    script([
      { tools: [{ id: "tu_1", name: "check_priority_date", input: { country: "mexico", category: "F2B", table: "FAD", priority_date: "2010-03-01" } }] },
      { text: ["Tu fecha (1 de marzo de 2010) ya es anterior al corte [1]."] },
    ]);
    const out = frames(await (await handler(mkReq({ lang: "es", query: "Soy de México, F2B, mi fecha de prioridad es marzo 2010", surface: "console" }))).text());
    expect(out.find((f) => f.t === "chart").chart).toMatchObject({ kind: "priority_check", priority_date: "2010-03-01" });
    expect(out.find((f) => f.t === "source").source.text).toMatch(/YA ES ANTERIOR/);
    expect(out.filter((f) => f.t === "delta").map((f) => f.text).join("")).not.toMatch(/no pude confirmar/);
  });

  it("show_chart emits a chart frame on the console only", async () => {
    const turns: MockTurn[] = [
      { tools: [{ id: "tu_1", name: "show_chart", input: { kind: "history", country: "india", category: "EB2", table: "FAD" } }] },
      { text: ["Listo."] },
    ];
    script(turns);
    const c = frames(await (await handler(mkReq({ lang: "es", query: "gráfica india eb2", surface: "console" }))).text());
    expect(c.find((f) => f.t === "chart").chart).toEqual({ kind: "history", table: "FAD", country: "india", category: "EB2" });
    bodies = [];
    script(turns);
    const w = frames(await (await handler(mkReq({ lang: "es", query: "gráfica india eb2", surface: "widget" }))).text());
    expect(w.find((f) => f.t === "chart")).toBeUndefined();
    expect((bodies[0].tools as { name: string }[]).map((t) => t.name)).not.toContain("show_chart");
    expect(JSON.stringify(bodies[1].messages)).toContain('"is_error":true');
  });

  it("bad tool input returns is_error to the model and the answer continues", async () => {
    script([
      { tools: [{ id: "tu_1", name: "get_series", input: { country: "brasil", category: "F4", table: "FAD" } }] },
      { text: ["Ese país no está en el panel."] },
    ]);
    const out = frames(await (await handler(mkReq({ lang: "es", query: "brasil F4" }))).text());
    expect(JSON.stringify(bodies[1].messages)).toMatch(/"is_error":true.*unknown country/);
    expect(out.some((f) => f.t === "error")).toBe(false);
  });

  it("past the tool budget the turn cannot call tools", async () => {
    process.env.VISABOT_TOOL_BUDGET_MS = "1";
    script([{ text: ["Respuesta con lo disponible."] }]);
    await new Promise((r) => setTimeout(r, 5));
    await (await handler(mkReq({ lang: "es", query: "México F4" }))).text();
    expect(bodies[0].tool_choice).toEqual({ type: "none" });
  });

  it("per-question domain reminders travel as a mid-conversation system message", async () => {
    script([{ text: ["ok"] }]);
    await (await handler(mkReq({ lang: "es", query: "¿Qué modelo gana en DFF?" }))).text();
    const msgs = bodies[0].messages as { role: string; content: string }[];
    expect(msgs.at(-1)!.role).toBe("system");
    expect(msgs.at(-1)!.content).toMatch(/RECORDATORIOS PARA ESTA PREGUNTA/);
    expect(msgs.at(-2)!.role).toBe("user");
  });
});

// decision_advice through the real handler: once the planning tool is called the
// assistant's narration is held and replaced by the code-written answer and table.
describe("chat handler — decision_advice end to end (scripted model)", () => {
  const script = (turns: MockTurn[]) => {
    let i = 0;
    vi.stubGlobal("fetch", vi.fn(async (url: string | URL) => {
      const u = String(url);
      if (u.startsWith("https://api.anthropic.com")) return sseResponse(anthropicSSE(turns[Math.min(i++, turns.length - 1)]));
      if (u.startsWith("https://cdn.test/data/")) {
        const buf = dataFile(u.replace("https://cdn.test/data/", ""));
        return { ok: true, arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) } as never;
      }
      throw new Error(`unexpected fetch ${u}`);
    }));
  };
  beforeEach(() => { process.env.ANTHROPIC_API_KEY = "test-key"; process.env.VISABOT_DATA_BASE = "https://cdn.test"; resetSyntheticData(); });
  afterEach(() => { vi.unstubAllGlobals(); resetSyntheticData(); });
  // Past the later of both charts' cutoffs, so neither is current (Jan 2027: DFF moved to 22JUN11).
  const cut = [row("mexico", "F2B", "FAD").priorityDate!, row("mexico", "F2B", "DFF").priorityDate!].sort()[1];
  const pd = new Date(Date.parse(cut + "T00:00:00Z") + 400 * 86400000).toISOString().slice(0, 10);
  const call = (id: string, table = "FAD") => ({ id, name: "decision_advice", input: { country: "mexico", category: "F2B", table, priority_date: pd } });

  it("es: a faithful narration gets the code-rendered table and no warning", async () => {
    script([{ tools: [call("tu_1")] }, { text: ["En la tabla FAD tu fecha aún no está vigente; por ahora conviene dar seguimiento [1]."] }]);
    const answer = frames(await (await handler(mkReq({ lang: "es", query: `México F2B FAD, fecha ${pd}, ¿preparo documentos?` }))).text())
      .filter((f) => f.t === "delta").map((f) => f.text).join("");
    expect(answer).toContain("Tabla de planeación (calculada por la herramienta");
    expect(answer).toMatch(/\| \d{4}-\d{2} \| \d+ % \(promedio\) \|/);
    expect(answer).not.toMatch(/Verificación: parte de esta respuesta/);
  });

  // what the user ends up seeing: the deltas after the last retraction
  const visible = (fr: { t: string; text?: string }[]) => {
    const k = fr.map((f) => f.t).lastIndexOf("reset");
    return fr.slice(k + 1).filter((f) => f.t === "delta").map((f) => f.text).join("");
  };

  it("en: the narration after a planning call is never shown; code writes the answer and the table", async () => {
    script([{ tools: [call("tu_1")] }, { text: ["Under FAD, file the I-485 ", "in March 2027. The probability is 100%."] }]);
    const fr = frames(await (await handler(mkReq({ lang: "en", query: `Mexico F2B FAD, PD ${pd}, when do I file?` }))).text());
    const answer = visible(fr);
    expect(answer).not.toMatch(/file the I-485|100%/);
    expect(answer).toMatch(/^\*\*Mexico · F2B · FAD\.\*\* Latest bulletin/);
    expect(answer).toMatch(/at the end of the published horizon \(\d{4}-\d{2}\) the probability used is/);
    expect(answer).toMatch(/How much to trust it: .*Brier skill score -0\.137/);
    expect(answer).toMatch(/does not say when to file/);
    expect(answer).toContain("Planning table (computed by the tool");
  });

  it("es: text written BEFORE the planning call never reaches the user, even for unrecognised wording", async () => {
    script([{ text: ["No dejes de presentar el I-485 en marzo. ", "Con tu fecha de prioridad y la tabla de Acción final, ", "ahora reviso la probabilidad mes a mes.\n\n"], tools: [call("tu_1")] }, { text: ["Listo."] }]);
    const fr = frames(await (await handler(mkReq({ lang: "es", query: `México F2B FAD, PD ${pd}, ¿ya me toca?` }))).text());
    expect(fr.some((f) => f.t === "reset")).toBe(false); // nothing to retract: no delta before the decision
    expect(fr.filter((f) => f.t === "delta").map((f) => f.text).join("")).not.toMatch(/presentar el I-485 en marzo|Listo/);
    const answer = visible(fr);
    expect(answer).not.toMatch(/presentar el I-485 en marzo|Listo/);
    expect(answer).toMatch(/^\*\*México · F2B · FAD\.\*\* Último boletín/);
    expect(answer).toContain("Tabla de planeación (calculada por la herramienta");
  });

  it("an already-current date gets the code-written explanation, never a promised table", async () => {
    const early = "1990-01-01";
    script([{ tools: [{ id: "tu_1", name: "decision_advice", input: { country: "mexico", category: "F2B", table: "FAD", priority_date: early } }] }, { text: ["ok"] }]);
    const answer = visible(frames(await (await handler(mkReq({ lang: "es", query: `México F2B FAD, PD ${early}` }))).text()));
    expect(answer).toMatch(/Tu fecha ya está vigente en ese boletín \(FAD\)/);
    expect(answer).not.toMatch(/Tabla de planeación|tabla de abajo/);
  });

  it("a failed planning call never releases the held narration: a fixed message instead", async () => {
    script([{ text: ["Reviso. "], tools: [{ id: "tu_1", name: "decision_advice", input: { country: "mexico", category: "F2B", table: "FAD", priority_date: "2027-02-30" } }] },
      { text: ["File the I-485 in March 2027. The probability is 100%."] }]);
    const answer = visible(frames(await (await handler(mkReq({ lang: "es", query: "México F2B FAD" }))).text()));
    expect(answer).not.toMatch(/Reviso|I-485 in March|100%/);
    expect(answer).toMatch(/^No se pudieron calcular las probabilidades de planeación/);
  });

  it("a run that breaks AFTER a successful planning call still shows the code answer, never the narration", async () => {
    script([{ tools: [call("tu_1")] }, { text: ["File the I-485 in March 2027."], omitStop: true }]);
    const fr = frames(await (await handler(mkReq({ lang: "en", query: `Mexico F2B FAD, PD ${pd}` }))).text());
    expect(fr.some((f) => f.t === "error")).toBe(true); // the run did break
    const answer = visible(fr);
    expect(answer).not.toMatch(/I-485 in March/);
    expect(answer).toMatch(/^\*\*Mexico · F2B · FAD\.\*\* Latest bulletin/);
    expect(answer).toContain("Planning table (computed by the tool");
  });

  it("a planning-looking question is held from its first token: no retraction needed", async () => {
    script([{ text: ["No dejes de presentar el I-485 en marzo. ", "Con tu fecha de prioridad y la tabla de Acción final, ", "ahora reviso la probabilidad mes a mes.\n\n"], tools: [call("tu_1")] }, { text: ["Listo."] }]);
    const fr = frames(await (await handler(mkReq({ lang: "es", query: `México F2B FAD, fecha ${pd}, ¿empiezo a preparar documentos?` }))).text());
    expect(fr.some((f) => f.t === "reset")).toBe(false);
    expect(fr.filter((f) => f.t === "delta").map((f) => f.text).join("")).not.toMatch(/presentar el I-485 en marzo|Listo/);
  });

  it("a held non-planning answer is released when the planning tool is never called", async () => {
    script([{ text: ["En 2027 el boletín se publica cada mes [1]."] }]);
    const answer = visible(frames(await (await handler(mkReq({ lang: "es", query: "¿Qué probabilidad hay de que cambie el boletín en 2027?" }))).text()));
    expect(answer).toMatch(/^En 2027 el boletín se publica cada mes/);
  });

  it("a planning-worded run cut BEFORE any tool call never releases its partial text", async () => {
    script([{ text: ["Presenta el I-485 en marzo de 2027 y "], omitStop: true }]);
    const fr = frames(await (await handler(mkReq({ lang: "es", query: `México F2B FAD, fecha ${pd}, ¿preparo documentos?` }))).text());
    expect(fr.some((f) => f.t === "error")).toBe(true);
    const all = fr.filter((f) => f.t === "delta").map((f) => f.text).join("");
    expect(all).not.toMatch(/I-485/);
    expect(all).toMatch(/^No se pudieron calcular las probabilidades de planeación/);
  });

  it("a planning follow-up without a year is held from its first token too", async () => {
    script([{ text: ["Presenta el I-485 en marzo. "], tools: [call("tu_1")] }, { text: ["ok"] }]);
    const fr = frames(await (await handler(mkReq({ lang: "es", query: "¿Y entonces preparo los documentos?" }))).text());
    expect(fr.some((f) => f.t === "reset")).toBe(false);
    expect(fr.filter((f) => f.t === "delta").map((f) => f.text).join("")).not.toMatch(/I-485/);
  });

  it("a priority check that returned is shown even when the planning call fails; it is not duplicated", async () => {
    const cpd = (id: string) => ({ id, name: "check_priority_date", input: { country: "mexico", category: "F2B", table: "FAD", priority_date: pd } });
    const bad = { id: "tu_1", name: "decision_advice", input: { country: "mexico", category: "F2B", table: "FAD", priority_date: "2027-02-30" } };
    script([{ tools: [cpd("tu_8"), cpd("tu_9"), bad] }, { text: ["ok"] }]);
    const answer = visible(frames(await (await handler(mkReq({ lang: "es", query: `México F2B FAD, PD ${pd}` }))).text()));
    expect(answer.split("Corte publicado").length - 1).toBe(1);
    expect(answer.indexOf("Corte publicado")).toBeLessThan(answer.indexOf("No se pudieron calcular"));
  });

  it("a timed filing step written without the planning tool is never shown: a fixed message instead", async () => {
    script([{ text: ["File the I-485 in March 2027."] }]);
    const fr = frames(await (await handler(mkReq({ lang: "en", query: "when do I file?" }))).text());
    const all = fr.filter((f) => f.t === "delta").map((f) => f.text).join("");
    expect(all).not.toMatch(/I-485/);
    expect(all).toMatch(/^This assistant does not say when to file/);
  });

  it("a planning-worded answer without the tool and without a timed step is released with the note", async () => {
    script([{ text: ["Conviene revisar el boletín cada mes [1]."] }]);
    const all = frames(await (await handler(mkReq({ lang: "es", query: "¿Debo prepararme?" }))).text()).filter((f) => f.t === "delta").map((f) => f.text).join("");
    expect(all).toMatch(/^Conviene revisar el boletín cada mes/);
    expect(all.match(/Nota: este asistente no puede decir cuándo presentar/g)).toHaveLength(1);
  });

  it("one planning call succeeds and another fails: the failure is said, never silent", async () => {
    const bad = { id: "tu_2", name: "decision_advice", input: { country: "mexico", category: "F2B", table: "DFF", priority_date: "2027-02-30" } };
    script([{ tools: [call("tu_1"), bad] }, { text: ["ok"] }]);
    const answer = visible(frames(await (await handler(mkReq({ lang: "es", query: `México F2B, PD ${pd}` }))).text()));
    expect(answer).toContain("Tabla de planeación (calculada por la herramienta");
    expect(answer).toMatch(/Algunas de las consultas de planeación de esta pregunta no se pudieron calcular/);
  });

  it("with check_priority_date too, the code-written check precedes the planning answer; repeated calls are not duplicated", async () => {
    const cpd = { id: "tu_9", name: "check_priority_date", input: { country: "mexico", category: "F2B", table: "FAD", priority_date: pd } };
    script([{ tools: [cpd, call("tu_1"), call("tu_2")] }, { text: ["ok"] }]);
    const answer = visible(frames(await (await handler(mkReq({ lang: "es", query: `México F2B FAD, PD ${pd}` }))).text()));
    expect(answer.indexOf("Tu fecha de prioridad: " + pd)).toBeGreaterThanOrEqual(0);
    expect(answer.indexOf("Corte publicado")).toBeLessThan(answer.indexOf("Último boletín"));
    expect(answer.split("Tabla de planeación").length - 1).toBe(1);
  });

  it("dated or immediate steps the preposition patterns miss are never shown", async () => {
    for (const text of ["Presenta el I-485 el 15 de marzo de 2027.", "Preséntalo mañana: el I-485 ya puede ir.", "Haz el examen médico la próxima semana."]) {
      script([{ text: [text] }]);
      const all = frames(await (await handler(mkReq({ lang: "es", query: "¿ya me toca?" }))).text()).filter((f) => f.t === "delta").map((f) => f.text).join("");
      expect(all).toMatch(/^Este asistente no dice cuándo presentar/);
      resetSyntheticData();
    }
  });

  it("a cut run holding an undated step prefix fails closed, even for unrecognised wording", async () => {
    script([{ text: ["Presenta el I-485 en "], omitStop: true }]);
    const all = frames(await (await handler(mkReq({ lang: "es", query: "¿ya me toca?" }))).text()).filter((f) => f.t === "delta").map((f) => f.text).join("");
    expect(all).not.toMatch(/I-485/);
    expect(all).toMatch(/^No se pudieron calcular/);
  });

  it("round-8 evasions are blocked: negation, infinitive, other verbs, no object, promises", async () => {
    for (const text of ["No dejes de presentar el I-485 en marzo.", "Remite el I-485 mañana.", "Viaja mañana.", "Es seguro que tu fecha estará vigente en marzo.", "Tu visa está garantizada."]) {
      script([{ text: [text] }]);
      const all = frames(await (await handler(mkReq({ lang: "es", query: "¿Qué hago?" }))).text()).filter((f) => f.t === "delta").map((f) => f.text).join("");
      expect(all, text).toMatch(/^Este asistente no dice cuándo presentar/);
      resetSyntheticData();
    }
  });

  it("a cut run with a step prefix and unrecognised wording is never shown", async () => {
    script([{ text: ["Presenta el I-"], omitStop: true }]);
    const all = frames(await (await handler(mkReq({ lang: "es", query: "¿Y ahora?" }))).text()).filter((f) => f.t === "delta").map((f) => f.text).join("");
    expect(all).not.toMatch(/Presenta/);
    expect(all).toMatch(/^La respuesta se interrumpió/);
  });

  it("a failed priority check without the planning tool is said by code", async () => {
    script([{ tools: [{ id: "tu_9", name: "check_priority_date", input: { country: "mexico", category: "F2B", table: "FAD", priority_date: "2027-02-30" } }] }, { text: ["Revisa los datos [1]."] }]);
    const all = frames(await (await handler(mkReq({ lang: "es", query: "México F2B" }))).text()).filter((f) => f.t === "delta").map((f) => f.text).join("");
    expect(all).toMatch(/No se pudo comprobar tu fecha de prioridad con la herramienta/);
  });

  it("round-9 evasions are blocked: 'this month', weekdays, split sentences, leaving, marriage, bare promises", async () => {
    for (const [lang, text] of [["es", "Presenta el I-485 este mes."], ["en", "File your I-485 this month."], ["es", "El lunes presenta el I-485."], ["es", "Presenta el I-485. Hazlo en marzo."],
      ["es", "Sal del país mañana."], ["es", "Cásate antes de marzo."], ["es", "Tu fecha estará vigente en marzo de 2027."], ["es", "Tu visa está asegurada."], ["en", "Your date will become current in March."]]) {
      script([{ text: [text] }]);
      const all = frames(await (await handler(mkReq({ lang, query: lang === "es" ? "¿Qué hago?" : "what now?" }))).text()).filter((f) => f.t === "delta").map((f) => f.text).join("");
      expect(all, text).toMatch(/^(Este asistente no dice|This assistant does not say)/);
      resetSyntheticData();
    }
  });

  it("the Dates for Filing chart name alone is not a step", async () => {
    script([{ text: ["La tabla de Fechas de presentación del boletín de diciembre de 2026 muestra el corte [1]."] }]);
    const all = frames(await (await handler(mkReq({ lang: "es", query: "¿Qué muestra la tabla DFF?" }))).text()).filter((f) => f.t === "delta").map((f) => f.text).join("");
    expect(all).toMatch(/^La tabla de Fechas de presentación del boletín/);
  });

  it("round-10: a 95 % posing as a probability, passive promises and a three-sentence split are blocked", async () => {
    for (const [query, text] of [["¿Qué probabilidad tengo?", "Tu fecha tiene 95 % de probabilidad de estar vigente [1]."], ["¿Qué hago?", "Tu visa será expedida en marzo."], ["¿Qué hago?", "Presenta el I-485. Es importante. Hazlo en marzo."]]) {
      script([{ text: [text] }]);
      const all = frames(await (await handler(mkReq({ lang: "es", query }))).text()).filter((f) => f.t === "delta").map((f) => f.text).join("");
      expect(all, text).not.toContain(text.slice(0, 12));
      resetSyntheticData();
    }
  });

  it("a cut run whose complete sentences hold a step is withheld whole", async () => {
    script([{ text: ["Presenta el I-485. Hazlo en mar"], omitStop: true }]);
    const all = frames(await (await handler(mkReq({ lang: "es", query: "¿Y ahora?" }))).text()).filter((f) => f.t === "delta").map((f) => f.text).join("");
    expect(all).not.toMatch(/Presenta/);
  });

  it("the required disclaimer with a month does not block a priority-check answer", async () => {
    script([{ text: ["Tu fecha aún no es vigente en el boletín de diciembre de 2026; no es una fecha para presentar [1]."] }]);
    const all = frames(await (await handler(mkReq({ lang: "es", query: "México F2B FAD" }))).text()).filter((f) => f.t === "delta").map((f) => f.text).join("");
    expect(all).toMatch(/^Tu fecha aún no es vigente/);
  });

  it("a planning answer written without the tool never carries an invented probability", async () => {
    script([{ text: ["Tu probabilidad es del 87 % [1]."] }]);
    const all = frames(await (await handler(mkReq({ lang: "es", query: "¿Qué probabilidad tengo?" }))).text()).filter((f) => f.t === "delta").map((f) => f.text).join("");
    expect(all).not.toMatch(/87/);
  });

  it("a guarantee word in a method explanation keeps the answer, with the note", async () => {
    script([{ text: ["La predicción conforme da cobertura garantizada bajo intercambiabilidad [1]."] }]);
    const all = frames(await (await handler(mkReq({ lang: "es", query: "¿Qué es la predicción conforme?" }))).text()).filter((f) => f.t === "delta").map((f) => f.text).join("");
    expect(all).toMatch(/^La predicción conforme da cobertura garantizada/);
  });

  it("English step phrasings without a preposition are caught", async () => {
    for (const text of ["You can file your I-485 next month.", "File the I-485 as soon as you can."]) {
      script([{ text: [text] }]);
      const all = frames(await (await handler(mkReq({ lang: "en", query: "is it my turn?" }))).text()).filter((f) => f.t === "delta").map((f) => f.text).join("");
      expect(all).toMatch(/^This assistant does not say when to file/);
      resetSyntheticData();
    }
  });

  it("an explanation without a step addressed to the user is released", async () => {
    script([{ text: ["Con Fechas de presentación, USCIS indica cada mes si acepta esa tabla para el ajuste de estatus [1]."] }]);
    const all = frames(await (await handler(mkReq({ lang: "es", query: "¿Qué son las Fechas de presentación?" }))).text()).filter((f) => f.t === "delta").map((f) => f.text).join("");
    expect(all).toMatch(/^Con Fechas de presentación, USCIS indica/);
  });

  it("a non-planning answer is released whole, without the planning note", async () => {
    script([{ text: ["El boletín se publica cada mes [1]."] }]);
    const answer = frames(await (await handler(mkReq({ lang: "es", query: "¿Qué es el boletín de visas?" }))).text())
      .filter((f) => f.t === "delta").map((f) => f.text).join("");
    expect(answer).toBe("El boletín se publica cada mes [1].");
  });

  // 13-dic-2026, seen in production: a planning question that names no chart ended in the
  // generic refusal (twice) or in a working note of the model (once), never in the question.
  describe("a planning question that names no chart", () => {
    const EN = "An employee from Mexico has an EB-3 priority date of October 13, 2024. Should we budget now for the attorney and the case file?";
    const ES = "Un empleado de México tiene una fecha de prioridad EB-3 del 13 de octubre de 2024. ¿Presupuestamos ya el abogado y el expediente?";
    const deltas = async (body: Record<string, unknown>) => frames(await (await handler(mkReq(body))).text()).filter((f) => f.t === "delta").map((f) => f.text).join("");
    const ASK_EN = /^Which chart should I use: FAD \(Final Action Dates\) or DFF \(Dates for Filing\)\?/;
    const ASK_ES = /^¿Con qué tabla lo calculo: FAD \(Final Action Dates\) o DFF \(Dates for Filing\)\?/;

    it.each([
      ["a leaked working note", "Table not specified; planning needs table. Ask FAD or DFF? Rules say ask. But could just ask briefly."],
      ["a clarifying question the step filter would withhold", "FAD, or the chart that lets you file the I-485 in months when USCIS allows it, such as March 2027?"],
      ["an answer without the tool", "Your probability is 63% by 2027."],
    ])("code asks for the chart instead of showing %s", async (_, text) => {
      script([{ text: [text] }]);
      const all = await deltas({ lang: "en", query: EN });
      expect(all).toMatch(ASK_EN);
      expect(all).not.toContain(text.slice(0, 20));
      expect(all).not.toMatch(/does not say when to file|Note: this assistant/);
    });

    it("es: the same, in Spanish", async () => {
      script([{ text: ["¿FAD o DFF?"] }]);
      expect(await deltas({ lang: "es", query: ES })).toMatch(ASK_ES);
    });

    it("the case may come from an earlier turn", async () => {
      script([{ text: ["Ask chart."] }]);
      const history = [{ role: "user", content: "My priority date is October 13, 2024, Mexico EB-3." }, { role: "assistant", content: "Understood." }];
      expect(await deltas({ lang: "en", query: "Should we budget for the attorney?", history })).toMatch(ASK_EN);
    });

    it("does not ask when the chart was named, now or before", async () => {
      script([{ text: ["Read the bulletin each month [1]."] }]);
      expect(await deltas({ lang: "en", query: `${EN} Use Final Action Dates.` })).toMatch(/^Read the bulletin/);
      resetSyntheticData();
      const history = [{ role: "user", content: "Mexico EB-3 FAD, please." }, { role: "assistant", content: "Understood." }];
      script([{ text: ["Read the bulletin each month [1]."] }]);
      expect(await deltas({ lang: "en", query: EN, history })).toMatch(/^Read the bulletin/);
    });

    it("does not ask when the planning tool ran anyway, nor for a question without a personal date", async () => {
      script([{ tools: [call("tu_1")] }, { text: ["ok"] }]);
      expect(await deltas({ lang: "en", query: EN })).toContain("Planning table (computed by the tool");
      resetSyntheticData();
      script([{ text: ["Gather civil documents early [1]."] }]);
      expect(await deltas({ lang: "en", query: "Which documents should an employer prepare in 2027?" })).toMatch(/^Gather civil documents/);
    });

    it("a timed-step question still gets the fixed message", async () => {
      script([{ text: ["File the I-485 in March 2027."] }]);
      expect(await deltas({ lang: "en", query: "My priority date is October 13, 2024, EB-3. When do I file the I-485?" })).toMatch(/^This assistant does not say when to file/);
    });
  });

  it("two calls (FAD and DFF) append two tables", async () => {
    script([{ tools: [call("tu_1", "FAD"), call("tu_2", "DFF")] }, { text: ["Compared both charts (FAD, DFF) [1][2]."] }]);
    const answer = frames(await (await handler(mkReq({ lang: "en", query: `Mexico F2B, PD ${pd}, FAD vs DFF?` }))).text())
      .filter((f) => f.t === "delta").map((f) => f.text).join("");
    expect(answer.match(/Planning table \(computed by the tool/g)).toHaveLength(2);
  });
});

import { toolStatus } from "../lib/visabot/agent.mjs";
describe("tool status line", () => {
  it("echoes only well-formed arguments, never free text the model put there", () => {
    expect(toolStatus("get_bulletin", { month: "Presenta el I-485 mañana" }, "es")).toBe("Abriendo el boletín de ");
    expect(toolStatus("get_bulletin", { month: "2026-12" }, "en")).toBe("Opening the 2026-12 bulletin");
    expect(toolStatus("get_series", { country: "mexico", category: "F2B; file now", table: "FAD" }, "en")).not.toMatch(/file now/);
  });
});
