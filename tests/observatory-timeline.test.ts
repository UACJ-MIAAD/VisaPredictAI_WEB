import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildPanel, type VisaPanelRow } from "@/lib/data/panel-core";
import { monthlyTimeline, runCaption, statusLegend, statusRuns, statusSummary, statusTitle } from "@/lib/observatory-timeline";

const row = (bulletinMonth: string, status: string, priorityDate: string | null = null): VisaPanelRow =>
  ({ country: "india", block: "empleo", category: "EB2", table: "FAD", bulletinMonth, status, priorityDate, daysSinceBase: null, movement: null });
const LATEST = "2003-03";
const rows = [
  row("2003-03", "C"), row("2002-10", "F", "2001-01-01"), row("2002-11", "C"), row("2002-12", "U"), row("2003-02", "UNK"),
];

describe("observatory timeline", () => {
  it("fills absent months across a year boundary without inventing dates", () => {
    const t = monthlyTimeline(rows);
    expect(t.map((m) => `${m.month} ${m.status}`)).toEqual([
      "2002-10 dated", "2002-11 current", "2002-12 unavailable", "2003-01 missing", "2003-02 unknown", "2003-03 current",
    ]);
    expect(t.filter((m) => m.status !== "dated").every((m) => m.priorityDate === null)).toBe(true);
  });

  it("returns nothing for an empty series", () => {
    expect(monthlyTimeline([])).toEqual([]);
    expect(statusRuns([])).toEqual([]);
    expect(statusSummary([], "es")).toBe("");
  });

  it("treats a dated status without a date as unknown", () => {
    expect(monthlyTimeline([row("2003-01", "F")])[0].status).toBe("unknown");
  });

  it("captions closed, single-month and open runs", () => {
    const run = { status: "current", from: "2019-07", to: "2022-07", months: 37 } as const;
    expect(runCaption(run, "2027-01", "es")).toBe("Sin fecha de corte · jul 2019–jul 2022 · 37 meses");
    expect(runCaption(run, "2027-01", "en")).toBe("No cutoff date · Jul 2019–Jul 2022 · 37 months");
    expect(runCaption(run, "2022-07", "es")).toBe("Sin fecha de corte · desde jul 2019 · 37 meses hasta ahora");
    expect(runCaption({ status: "unavailable", from: "2007-08", to: "2007-08", months: 1 }, LATEST, "en")).toBe("Category not authorized · Aug 2007 · 1 month");
    expect(runCaption({ status: "dated", from: "2007-08", to: "2007-08", months: 1 }, LATEST, "es")).toMatch(/^Corte publicado/);
  });

  it("gives every status its own words", () => {
    for (const lang of ["es", "en"] as const) {
      expect(new Set((["dated", "current", "unavailable", "missing", "unknown"] as const).map((s) => statusLegend(s, lang))).size).toBe(5);
      expect(new Set((["current", "unavailable", "missing", "unknown"] as const).map((s) => statusTitle(s, lang))).size).toBe(4);
    }
    expect(statusSummary(monthlyTimeline(rows), "es")).toBe("Meses: 1 con fecha, 2 en Current, 1 no disponibles, 1 sin registro, 1 sin reconocer.");
  });

  it("partitions every published series into alternating runs", () => {
    const panel = buildPanel(readFileSync("public/data/visa_panel_long.csv", "utf8"));
    const groups = new Map<string, VisaPanelRow[]>();
    for (const r of panel.rows) {
      const key = `${r.country}/${r.category}/${r.table}`;
      groups.set(key, [...(groups.get(key) ?? []), r]);
    }
    for (const [key, series] of groups) {
      const timeline = monthlyTimeline(series), runs = statusRuns(timeline);
      expect(runs.reduce((n, r) => n + r.months, 0), key).toBe(timeline.length);
      expect(runs.every((r, i) => !i || r.status !== runs[i - 1].status), key).toBe(true);
      expect(timeline.filter((m) => m.status !== "missing").length, key).toBe(series.length);
    }
  });
});
