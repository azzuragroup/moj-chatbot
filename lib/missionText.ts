/**
 * Wynik misji jako zwykły tekst – do przycisku „Kopiuj jako tekst”. Czysta logika bez rejestru misji
 * (instrukcje dla modelu nie trafiają do przeglądarki) i bez lokalnych importów wartości.
 */
import type { MissionResponse } from "./missionsCore";

type Result = Extract<MissionResponse, { ok: true }>;

/** Data i godzina wykonania po polsku, czas polski, np. „29 listopada 2026, 14:32”. */
export function formatMissionDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("pl-PL", { timeZone: "Europe/Warsaw", dateStyle: "long", timeStyle: "short" }).format(d);
}

export function missionToText(result: Result, nazwa = ""): string {
  const lines: string[] = [];
  if (nazwa) lines.push(nazwa, "");
  for (const s of result.sekcje) {
    lines.push(s.tytul);
    if (s.tekst) lines.push(s.tekst);
    for (const p of s.punkty ?? []) lines.push(`- ${p}`);
    if (s.tabela) {
      lines.push([s.tabela.naglowek, ...s.tabela.kolumny].join(" | "));
      for (const w of s.tabela.wiersze) lines.push([w.nazwa, ...w.komorki].join(" | "));
    }
    lines.push("");
  }
  if (result.bezZrodel || result.zrodla.length) lines.push("Źródła");
  if (result.bezZrodel) lines.push(result.bezZrodel);
  else result.zrodla.forEach((z, i) => lines.push(`[${i + 1}] ${z.tytul}${z.rodzaj ? ` (${z.rodzaj})` : ""}${z.url ? ` – ${z.url}` : ""}`));
  if (result.bezZrodel || result.zrodla.length) lines.push("");
  lines.push(`Wykonano: ${formatMissionDate(result.wykonano)}`);
  return lines.join("\n");
}
