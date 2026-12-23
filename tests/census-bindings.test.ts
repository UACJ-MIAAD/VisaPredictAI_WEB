import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { censusValues, renderCensus } from "../lib/census-bindings.mjs";

const facts = JSON.parse(readFileSync("public/data/key_facts.json", "utf8"));
const eda = JSON.parse(readFileSync("public/data/eda_facts.json", "utf8"));

describe("census bindings from a verified cut", () => {
  it("renders the actual cut and every source binding without a stale fallback", () => {
    const values = censusValues(facts, eda);
    expect(renderCensus("{{census:n_obs:comma}} / {{census:n_months}} / {{census:date_last}}", values)).toBe(`${facts.n_obs.toLocaleString("en-US")} / ${facts.n_months} / ${facts.date_last}`);
    for (const path of ["content/source.html", ...readdirSync("content/en").filter((f) => f.endsWith(".html")).map((f) => `content/en/${f}`)]) {
      expect(renderCensus(readFileSync(path, "utf8"), values)).not.toContain("{{census:");
    }
  });
  it("never hand-types a panel observation count in the ES or EN source (they go stale every cut)", () => {
    // The EN pages said "298 obs" / "132 obs" for months after the ES source moved to bindings.
    const typed = /\b(?:\d{1,3},\d{3}|\d{3})(?:&nbsp;|\s)?(?:obs\b|observations\b|observaciones\b)/;
    for (const path of ["content/source.html", ...readdirSync("content/en").filter((f) => f.endsWith(".html")).map((f) => `content/en/${f}`)]) {
      expect(readFileSync(path, "utf8").match(typed)?.[0] ?? null, path).toBeNull();
    }
  });
  it("never hand-types the number of structural series", () => {
    // "194 series" outlived the restored panel, which has 195.
    for (const path of ["content/source.html", "content/en/datos.html", "content/en/eda.html"]) {
      const html = readFileSync(path, "utf8");
      expect(html, path).toContain("{{census:n_series}}");
      expect(html.match(/\b\d{3} (?:series|structural series)\b/)?.[0] ?? null, path).toBeNull();
    }
  });
  it("changes the emitted census when a new cut arrives", () => {
    const values = censusValues(facts, eda);
    expect(renderCensus("{{census:n_obs:comma}} observations", { ...values, n_obs: values.n_obs + 150 })).toBe(`${(facts.n_obs + 150).toLocaleString("en-US")} observations`);
  });
  it.each(["{{census:typo}}", "{{census:n_obs:invalid}}", "{{census:date_last:comma}}"])("rejects unknown or malformed binding %s", (source) => {
    expect(() => renderCensus(source, censusValues(facts, eda))).toThrow();
  });
  it("rejects a cross-cut or incomplete census", () => {
    const changed = structuredClone(eda);
    changed.panel.n_obs += 1;
    expect(() => censusValues(facts, changed)).toThrow("inconsistent");
    expect(() => censusValues(facts, { ...eda, series: eda.series.slice(1) })).toThrow("census");
    expect(() => censusValues({ ...facts, n_obs: true }, eda)).toThrow("invalid");
  });
});
