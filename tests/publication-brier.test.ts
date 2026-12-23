import { describe, expect, it } from "vitest";
import articleFacts from "@/lib/article/article-facts.json";
import { FPT_BRIER } from "@/lib/publication-data";

// La tabla de /publicacion estuvo tecleada a mano y se quedó en diciembre junto a un párrafo de enero.
describe("publication Brier table", () => {
  const value = (name: string) => (articleFacts.facts as Record<string, { value?: number }>)[name].value;

  it("equals the article facts at every horizon", () => {
    const keys = ["One", "Three", "Five", "Ten", "Fifteen"];
    expect(FPT_BRIER.map((r) => r.months)).toEqual([12, 36, 60, 120, 180]);
    FPT_BRIER.forEach((row, i) => {
      expect(row.n).toBe(value(`fN${keys[i]}`));
      expect(row.fpt).toBe(value(`fBSim${keys[i]}`));
      expect(row.velocity).toBe(value(`fBVel${keys[i]}`));
      expect(row.blend).toBe(i < 3 ? value(`fBBlend${keys[i]}`) : null);
      expect(row.reference).toBe(i < 3 ? value(`fBRef${keys[i]}`) : null);
    });
  });
});
