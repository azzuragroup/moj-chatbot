import "server-only";

/** Kolumny listy tematów. Starsza wersja tabeli nie ma jeszcze pól z planu (`szczegoly`). */
export const OLD_COLUMNS = "id, tytul, fraza, frazy, grupa, status, link, uwagi, priorytet, miesiac, artykul";
export const COLUMNS = `${OLD_COLUMNS}, szczegoly`;

/** Brak kolumny albo nowego statusu: trzeba uruchomić drugi, krótki SQL. */
export const needsUpdate = (code: string | undefined) => code === "42703" || code === "PGRST204" || code === "23514";

/** Brak tabeli (42P01, PGRST205) to osobny komunikat, bo trzeba uruchomić SQL. */
export function dbError(error: { code?: string } | null, action: string) {
  console.error("[artykuły]", action, error?.code ?? "brak konfiguracji");
  const missing = error?.code === "42P01" || error?.code === "PGRST205";
  const message = missing
    ? "Lista tematów nie jest jeszcze włączona w bazie. Pisać artykuły możesz już teraz."
    : needsUpdate(error?.code)
      ? "Lista tematów w bazie wymaga aktualizacji. Uruchom w Supabase ostatni blok z pliku baza.sql."
      : `Nie udało się ${action}. Spróbuj ponownie.`;
  return Response.json({ ok: false, brakTabeli: missing, message }, { status: 503 });
}
