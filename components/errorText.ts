/**
 * Komunikat błędu dla osoby korzystającej z aplikacji: zwykłe zdanie po polsku, bez „Błąd:”.
 * Polskie komunikaty z serwera (limit, blokada konta, filtr) przechodzą bez zmian; techniczne
 * teksty przeglądarki albo surowe dane z serwera zamieniamy na spokojne zdanie.
 * Czysta logika bez importów (testowana bezpośrednio w Node).
 */
export const CONNECTION_PROBLEM = "Nie udało się połączyć z serwerem. Sprawdź internet i spróbuj ponownie.";
export const GENERIC_PROBLEM = "Coś poszło nie tak. Spróbuj ponownie za chwilę.";

const ENGLISH_ERROR =
  /^(error\b|internal server|bad request|unauthorized|forbidden|not found|service unavailable|bad gateway|gateway timeout|unexpected|cannot |undefined|null$|\d{3}\b)/i;
const TECHNICAL = /failed to fetch|networkerror|load failed|network request failed|fetch failed|econn|timeout|aborted/i;

export function friendlyError(value: unknown): string {
  let text = value instanceof Error ? value.message : typeof value === "string" ? value : "";
  text = text.trim();
  // Odpowiedź serwera jako JSON: bierzemy z niej tylko polskie zdanie (pole message).
  if (text.startsWith("{")) {
    try {
      const data = JSON.parse(text) as { message?: unknown };
      text = typeof data.message === "string" ? data.message.trim() : "";
    } catch {
      text = "";
    }
  }
  text = text.replace(/^błąd:\s*/i, "");
  if (!text) return GENERIC_PROBLEM;
  if (TECHNICAL.test(text)) return CONNECTION_PROBLEM;
  // Typowe angielskie komunikaty serwera i przeglądarki (np. „Internal Server Error”).
  if (ENGLISH_ERROR.test(text)) return GENERIC_PROBLEM;
  return text;
}
