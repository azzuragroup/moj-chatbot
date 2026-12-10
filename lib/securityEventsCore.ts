/**
 * Zdarzenia bezpieczeństwa – część bez bazy (testowana w Node). Zapis i odczyt: lib/securityEvents.ts.
 * Zapisujemy tylko rodzaj i krótki powód – nigdy treść rozmowy, odrzuconej wiadomości ani dokumentu.
 */

export const SECURITY_EVENT_KINDS = [
  "odrzucone wejście",
  "odrzucony dokument",
  "zatrzymana odpowiedź",
  "limit godzinowy",
  "limit dzienny",
  "brak dostępu",
  // Akcje administratora w /admin/users (kto: administrator; kogo: w powodzie; kiedy: created_at).
  "blokada konta",
  "odblokowanie konta",
] as const;

export type SecurityEventKind = (typeof SECURITY_EVENT_KINDS)[number];

/** Przekroczenia limitów zapisujemy najwyżej raz na 10 minut dla jednej osoby i jednego rodzaju limitu. */
export const LIMIT_EVENT_COOLDOWN_MS = 10 * 60 * 1000;

export const isLimitKind = (kind: SecurityEventKind) => kind === "limit godzinowy" || kind === "limit dzienny";

/** Czy zapisać przekroczenie limitu: tak, gdy ostatnie takie zdarzenie tej osoby było ponad 10 minut temu (albo nie było go). */
export function shouldLogLimit(lastLoggedAt: Date | null, now: Date = new Date()): boolean {
  return !lastLoggedAt || now.getTime() - lastLoggedAt.getTime() >= LIMIT_EVENT_COOLDOWN_MS;
}

/** Powód ma być krótki: jedna linia, najwyżej 200 znaków. */
export function shortReason(reason: string): string {
  const oneLine = reason.replace(/\s+/g, " ").trim();
  return oneLine.length > 200 ? `${oneLine.slice(0, 199)}…` : oneLine;
}

export type UsageRow = { user_id: string; user_email: string | null; input_tokens: number; output_tokens: number };

/** Top użytkowników według tokenów (suma wejścia i wyjścia), od największego zużycia. */
export function topUsersByTokens(rows: UsageRow[], limit = 10) {
  const byUser = new Map<string, { userId: string; email: string | null; tokens: number; calls: number }>();
  for (const r of rows) {
    const entry = byUser.get(r.user_id) ?? { userId: r.user_id, email: r.user_email, tokens: 0, calls: 0 };
    entry.tokens += (r.input_tokens ?? 0) + (r.output_tokens ?? 0);
    entry.calls += 1;
    entry.email ??= r.user_email;
    byUser.set(r.user_id, entry);
  }
  return [...byUser.values()].sort((a, b) => b.tokens - a.tokens || b.calls - a.calls).slice(0, limit);
}

export type EventRow = { created_at: string; user_id: string | null; user_email: string | null; kind: string; reason: string };

/** Alerty: kto dziś przekroczył limit – osoba, rodzaj limitu, ile razy zapisano i kiedy ostatnio. */
export function limitAlerts(events: EventRow[]) {
  const byKey = new Map<string, { email: string | null; userId: string | null; kind: string; count: number; last: string }>();
  for (const e of events) {
    if (e.kind !== "limit godzinowy" && e.kind !== "limit dzienny") continue;
    const key = `${e.user_id ?? e.user_email}|${e.kind}`;
    const entry = byKey.get(key) ?? { email: e.user_email, userId: e.user_id, kind: e.kind, count: 0, last: e.created_at };
    entry.count += 1;
    if (e.created_at > entry.last) entry.last = e.created_at;
    byKey.set(key, entry);
  }
  return [...byKey.values()].sort((a, b) => (a.last < b.last ? 1 : -1));
}

const polishTime = new Intl.DateTimeFormat("pl-PL", {
  timeZone: "Europe/Warsaw",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

/** Czas polski, np. „03.12.2026, 14:05:09”. */
export function formatPolishTime(iso: string): string {
  return polishTime.format(new Date(iso));
}

/** Próg ostrzeżenia: 80% dziennego limitu tokenów. */
export const DAILY_WARNING_SHARE = 0.8;

/**
 * Alert „blisko limitu”: osoby, które dziś zużyły co najmniej 80% dziennego limitu tokenów
 * (także te, które już go przekroczyły), od największego zużycia.
 */
export function dailyUsageAlerts(rows: UsageRow[], dailyLimit: number, share = DAILY_WARNING_SHARE) {
  return topUsersByTokens(rows, Number.POSITIVE_INFINITY)
    .filter((u) => u.tokens >= dailyLimit * share)
    .map((u) => ({ ...u, percent: Math.floor((u.tokens / dailyLimit) * 100), exceeded: u.tokens >= dailyLimit }));
}

/** Ile zostało do odnowienia limitu, np. „14 h 50 min”. */
export function timeLeft(from: Date, to: Date): string {
  const minutes = Math.max(0, Math.ceil((to.getTime() - from.getTime()) / 60_000));
  const h = Math.floor(minutes / 60);
  const min = minutes % 60;
  return h > 0 ? `${h} h ${min} min` : `${min} min`;
}
