// Monthly timeline of one bulletin series, for the date observatory.
//
// The curve only exists where the bulletin published a cutoff. The status
// ribbon under it says what happened in every other month, so the timeline
// covers each calendar month between the first and last observation, including
// the ones the panel has no row for. It never invents a date: a filled month
// carries status "missing" and nothing else.
import type { VisaPanelRow } from "./data/panel-core";

export type MonthStatus = "dated" | "current" | "unavailable" | "unknown" | "missing";
export type TimelineMonth = { month: string; status: MonthStatus; priorityDate: string | null };
export type StatusRun = { status: MonthStatus; from: string; to: string; months: number };

const ordinal = (m: string) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)) - 1;
const fromOrdinal = (n: number) => `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, "0")}`;

function statusOf(row: Pick<VisaPanelRow, "status" | "priorityDate"> | undefined): MonthStatus {
  if (!row) return "missing";
  if (row.status === "C") return "current";
  if (row.status === "U") return "unavailable";
  return row.status === "F" && row.priorityDate ? "dated" : "unknown";
}

/** Every calendar month from the first to the last row, in order. */
export function monthlyTimeline(rows: readonly VisaPanelRow[]): TimelineMonth[] {
  if (!rows.length) return [];
  const byMonth = new Map(rows.map((r) => [r.bulletinMonth, r]));
  const at = rows.map((r) => ordinal(r.bulletinMonth));
  const first = Math.min(...at), last = Math.max(...at);
  return Array.from({ length: last - first + 1 }, (_, i) => {
    const month = fromOrdinal(first + i);
    const row = byMonth.get(month);
    const status = statusOf(row);
    return { month, status, priorityDate: status === "dated" ? row!.priorityDate : null };
  });
}

/** Consecutive months that share a status. */
export function statusRuns(timeline: readonly TimelineMonth[]): StatusRun[] {
  const runs: StatusRun[] = [];
  for (const { month, status } of timeline) {
    const run = runs.at(-1);
    if (run?.status === status) { run.to = month; run.months++; }
    else runs.push({ status, from: month, to: month, months: 1 });
  }
  return runs;
}

type Lang = "es" | "en";
const TEXT: Record<Exclude<MonthStatus, "dated">, Record<Lang, { title: string; gloss: string; legend: string }>> = {
  current: {
    es: { title: "Current", gloss: "Sin fecha de corte", legend: "Current: sin fecha de corte ese mes" },
    en: { title: "Current", gloss: "No cutoff date", legend: "Current: no cutoff date that month" },
  },
  unavailable: {
    es: { title: "No disponible", gloss: "Categoría no autorizada", legend: "No disponible: categoría no autorizada ese mes" },
    en: { title: "Unavailable", gloss: "Category not authorized", legend: "Unavailable: category not authorized that month" },
  },
  // Neutral on purpose: the bulletin may have had no column for the area, may
  // have merged the row with another category, or the row may not be in the panel.
  missing: {
    es: { title: "Sin registro", gloss: "Sin registro de esta serie", legend: "Sin registro de esta serie ese mes" },
    en: { title: "No record", gloss: "No record for this series", legend: "No record for this series that month" },
  },
  unknown: {
    es: { title: "Sin observación", gloss: "Estado no reconocido", legend: "Estado no reconocido" },
    en: { title: "No observation", gloss: "Unrecognized status", legend: "Unrecognized status" },
  },
};

export const statusTitle = (status: Exclude<MonthStatus, "dated">, lang: Lang) => TEXT[status][lang].title;

export const statusLegend = (status: MonthStatus, lang: Lang) =>
  status === "dated" ? (lang === "en" ? "Published date (on the curve)" : "Fecha publicada (en la curva)") : TEXT[status][lang].legend;

const shortMonth = (m: string, lang: Lang) =>
  new Intl.DateTimeFormat(lang === "en" ? "en-US" : "es-MX", { month: "short", year: "numeric", timeZone: "UTC" })
    .format(new Date(`${m}-01T00:00:00Z`)).replace(" de ", " ");

/** What the readout says under a month without a cutoff, with the whole run it
 * belongs to. A run that reaches the latest bulletin has not ended. */
export function runCaption(run: StatusRun, latestBulletin: string, lang: Lang): string {
  if (run.status === "dated") return lang === "en" ? "Published cutoff · historical observation" : "Corte publicado · observación histórica";
  const en = lang === "en";
  const count = `${run.months} ${en ? (run.months === 1 ? "month" : "months") : run.months === 1 ? "mes" : "meses"}`;
  const from = shortMonth(run.from, lang);
  const span = run.to === latestBulletin
    ? (en ? `since ${from} · ${count} so far` : `desde ${from} · ${count} hasta ahora`)
    : run.months === 1 ? `${from} · ${count}` : `${from}–${shortMonth(run.to, lang)} · ${count}`;
  return `${TEXT[run.status][lang].gloss} · ${span}`;
}

/** Months per status, for the text alternative of the chart. */
export function statusSummary(timeline: readonly TimelineMonth[], lang: Lang): string {
  const names: Array<[MonthStatus, string]> = lang === "en"
    ? [["dated", "with a date"], ["current", "Current"], ["unavailable", "unavailable"], ["missing", "without a record"], ["unknown", "unrecognized"]]
    : [["dated", "con fecha"], ["current", "en Current"], ["unavailable", "no disponibles"], ["missing", "sin registro"], ["unknown", "sin reconocer"]];
  const parts = names.flatMap(([status, name]) => {
    const n = timeline.filter((m) => m.status === status).length;
    return n ? [`${n} ${name}`] : [];
  });
  return parts.length ? `${lang === "en" ? "Months" : "Meses"}: ${parts.join(", ")}.` : "";
}
