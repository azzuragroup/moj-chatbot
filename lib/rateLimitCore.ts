/**
 * Limity (warstwa 3) – część bez bazy danych, testowana bezpośrednio w Node
 * (tests/rate-limit.test.mjs). Odczyt i zapis licznika: lib/rateLimit.ts.
 * Dwa niezależne limity na osobę: 50 wywołań na godzinę i 10 000 tokenów na dzień
 * (dzień od północy czasu polskiego).
 */

export const DEFAULT_LIMIT_PER_HOUR = 50;
export const WINDOW_MS = 60 * 60 * 1000;

/** Próg z RATE_LIMIT_PER_HOUR; brak albo zła wartość → 50. */
export function limitPerHour(raw: string | undefined): number {
  const n = Number(raw?.trim());
  return Number.isInteger(n) && n > 0 ? n : DEFAULT_LIMIT_PER_HOUR;
}

/**
 * Decyzja na podstawie wywołań tej osoby z ostatnich 60 minut (daty rosnąco).
 * Przy przekroczeniu: za ile minut zwolni się miejsce – wtedy, gdy wypadnie z okna
 * tyle najstarszych wywołań, żeby zostało ich mniej niż limit.
 */
export function decide(
  recent: Date[],
  limit: number,
  now: Date = new Date(),
): { ok: true; used: number } | { ok: false; used: number; retryMinutes: number } {
  const used = recent.length;
  if (used < limit) return { ok: true, used };
  const freesAt = recent[used - limit].getTime() + WINDOW_MS;
  const retryMinutes = Math.max(1, Math.ceil((freesAt - now.getTime()) / 60_000));
  return { ok: false, used, retryMinutes };
}

function minutesPl(n: number) {
  if (n === 1) return "1 minutę";
  const last = n % 10;
  const lastTwo = n % 100;
  return last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14) ? `${n} minuty` : `${n} minut`;
}

export function limitMessage(limit: number, retryMinutes: number) {
  return `Wykorzystano limit ${limit} zapytań na godzinę. Spróbuj ponownie za ${minutesPl(retryMinutes)}.`;
}

/** Wynik sprawdzenia limitów: przepuszczamy (usageId – wiersz w api_usage) albo odmawiamy (429 – limit, 503 – licznik niedostępny). */
export type LimitDecision =
  | { ok: true; usageId: number }
  | { ok: false; status: 429 | 503; message: string };

/** Rodzaj przekroczonego limitu – tak samo nazwany w tabeli security_events. */
export type LimitKind = "limit godzinowy" | "limit dzienny";

/**
 * Miejsce, w którym trzymamy licznik. W aplikacji to tabela api_usage (lib/rateLimit.ts),
 * w testach – zwykła tablica w pamięci.
 * recent: daty wywołań TEJ osoby późniejsze niż `since` (rosnąco); null = nie udało się odczytać.
 * tokensSince: suma tokenów (wejście + wyjście) TEJ osoby od `since`; null = nie udało się odczytać.
 * record: zapis jednego wywołania; numer wiersza albo null, gdy nie udało się zapisać.
 * limitHit: informacja o przekroczeniu (zapis zdarzenia bezpieczeństwa); nie blokuje odpowiedzi.
 */
export type UsageStore = {
  recent(userId: string, since: Date, max: number): Promise<Date[] | null>;
  tokensSince(userId: string, since: Date): Promise<number | null>;
  record(entry: { userId: string; email: string | null; endpoint: string; model: string | null }): Promise<number | null>;
  limitHit?(kind: LimitKind, reason: string): Promise<void>;
};

export type Limits = { perHour: number; dailyTokens: number };

/**
 * Cała logika limitów bez bazy: wywołania osoby z ostatnich 60 minut, tokeny od północy
 * czasu polskiego, decyzja i zapis nowego wywołania. Liczniki są osobne dla każdego konta
 * (po user_id z sesji). Gdy licznika nie da się odczytać ani zapisać – odmawiamy.
 */
export async function checkLimitWith(
  store: UsageStore,
  user: { id: string; email: string | null },
  endpoint: string,
  model: string | null,
  limits: Limits,
  now: Date = new Date(),
): Promise<LimitDecision> {
  const unavailable = { ok: false, status: 503, message: LIMIT_UNAVAILABLE } as const;

  // 1. Limit godzinowy: liczba wywołań.
  const recent = await store.recent(user.id, new Date(now.getTime() - WINDOW_MS), limits.perHour + 100);
  if (!recent) return unavailable;
  const decision = decide(recent, limits.perHour, now);
  if (!decision.ok) {
    console.info("[limit] przekroczony limit godzinowy", { endpoint, wywolania: decision.used, limit: limits.perHour });
    await store.limitHit?.("limit godzinowy", `${decision.used} wywołań w ciągu godziny (limit ${limits.perHour})`);
    return { ok: false, status: 429, message: limitMessage(limits.perHour, decision.retryMinutes) };
  }

  // 2. Limit dzienny: tokeny od północy czasu polskiego (niezależny od godzinowego).
  const tokens = await store.tokensSince(user.id, warsawDayStart(now));
  if (tokens === null) return unavailable;
  if (tokens >= limits.dailyTokens) {
    console.info("[limit] przekroczony limit dzienny", { endpoint, tokeny: tokens, limit: limits.dailyTokens });
    await store.limitHit?.("limit dzienny", `${tokens} tokenów dzisiaj (limit ${limits.dailyTokens})`);
    return { ok: false, status: 429, message: dailyLimitMessage(limits.dailyTokens, nextWarsawMidnight(now), now) };
  }

  const usageId = await store.record({ userId: user.id, email: user.email, endpoint, model });
  if (usageId === null) return unavailable;
  return { ok: true, usageId };
}

// ---------------------------------------------------------------------------------------
// Dzienny limit tokenów

export const DEFAULT_DAILY_TOKENS = 10_000;
export const POLISH_TIME_ZONE = "Europe/Warsaw";

/** Próg z DAILY_TOKEN_LIMIT; brak albo zła wartość → 10 000. */
export function dailyTokenLimit(raw: string | undefined): number {
  const n = Number(raw?.trim());
  return Number.isInteger(n) && n > 0 ? n : DEFAULT_DAILY_TOKENS;
}

const warsawParts = new Intl.DateTimeFormat("en-US", {
  timeZone: POLISH_TIME_ZONE,
  hourCycle: "h23",
  year: "numeric",
  month: "numeric",
  day: "numeric",
  hour: "numeric",
  minute: "numeric",
  second: "numeric",
});

/** Data i godzina w Polsce dla danej chwili. */
function inWarsaw(date: Date) {
  const p = Object.fromEntries(warsawParts.formatToParts(date).map((x) => [x.type, Number(x.value)]));
  return { y: p.year, m: p.month, d: p.day, h: p.hour, min: p.minute, s: p.second };
}

/** Przesunięcie czasu polskiego względem UTC w danej chwili (1 h zimą, 2 h latem). */
function warsawOffsetMs(date: Date): number {
  const w = inWarsaw(date);
  const asUtc = Date.UTC(w.y, w.m - 1, w.d, w.h, w.min, w.s);
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

/** Chwila, w której w Polsce zaczyna się dzień (y, m, d) – z poprawką na zmianę czasu. */
function warsawMidnight(y: number, m: number, d: number): Date {
  const localMidnight = Date.UTC(y, m - 1, d);
  let guess = localMidnight - warsawOffsetMs(new Date(localMidnight));
  guess = localMidnight - warsawOffsetMs(new Date(guess));
  return new Date(guess);
}

/** Dzisiejsza północ czasu polskiego. */
export function warsawDayStart(now: Date = new Date()): Date {
  const w = inWarsaw(now);
  return warsawMidnight(w.y, w.m, w.d);
}

/** Najbliższa północ czasu polskiego – wtedy odnawia się dzienny limit. */
export function nextWarsawMidnight(now: Date = new Date()): Date {
  const w = inWarsaw(now);
  return warsawMidnight(w.y, w.m, w.d + 1);
}

/** 10000 → „10 000”. */
export function formatTokens(n: number): string {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

export function dailyLimitMessage(limit: number, resetsAt: Date, now: Date = new Date()): string {
  const minutes = Math.max(1, Math.ceil((resetsAt.getTime() - now.getTime()) / 60_000));
  const h = Math.floor(minutes / 60);
  const min = minutes % 60;
  const left = h > 0 ? `${h} h ${min} min` : `${min} min`;
  return (
    `Dzienny limit ${formatTokens(limit)} tokenów się skończył. ` +
    `Odnowi się o północy czasu polskiego (za ${left}).`
  );
}

// ---------------------------------------------------------------------------------------
// Rejestr użycia: tokeny i model zapisywane w wierszu api_usage po wywołaniu modelu

/** Użycie zwrócone przez AI SDK (usage / totalUsage z generateText i streamText, usage z generateImage). */
export type TokenUsage = { inputTokens?: number | undefined; outputTokens?: number | undefined };

export type UsageTotals = { model: string | null; inputTokens: number; outputTokens: number };

/**
 * Zbiera użycie wszystkich wywołań modelu w jednym zapytaniu użytkownika (np. odpowiedź
 * czatu + tytuł rozmowy, kilka maili w triage) i po każdym dopisaniu zapisuje sumy w jego
 * wierszu api_usage. Zapisy idą po kolei, więc ostatni zawsze ma pełną sumę.
 */
export type UsageRecorder = {
  add(model: string | null | undefined, usage: TokenUsage | null | undefined): Promise<void>;
  totals(): UsageTotals;
  /**
   * Produkty z katalogu wskazane z nazwy albo marki w tym zapytaniu (identyfikatory, bez treści pytania).
   * Zapisywane w kolumnie api_usage.catalog_products – statystyka w panelu administratora.
   */
  products(slugs: Iterable<string>): Promise<void>;
};

const asCount = (n: number | undefined) => (typeof n === "number" && Number.isFinite(n) && n > 0 ? Math.round(n) : 0);

export function createUsageRecorder(
  write: (totals: UsageTotals) => Promise<void>,
  writeProducts?: (slugs: string[]) => Promise<void>,
): UsageRecorder {
  const models: string[] = [];
  let inputTokens = 0;
  let outputTokens = 0;
  let queue: Promise<void> = Promise.resolve();
  const totals = (): UsageTotals => ({ model: models.length ? models.join(", ") : null, inputTokens, outputTokens });
  return {
    totals,
    add(model, usage) {
      if (model && !models.includes(model)) models.push(model);
      inputTokens += asCount(usage?.inputTokens);
      outputTokens += asCount(usage?.outputTokens);
      const snapshot = totals();
      queue = queue.then(() => write(snapshot)).catch(() => {});
      return queue;
    },
    products(slugs) {
      const list = [...new Set(slugs)].filter(Boolean).sort();
      if (list.length === 0 || !writeProducts) return queue;
      // Osobny zapis: błąd tutaj nie może zgubić tokenów (limit dzienny).
      queue = queue.then(() => writeProducts(list)).catch(() => {});
      return queue;
    },
  };
}

export const LIMIT_UNAVAILABLE =
  "Nie udało się sprawdzić limitu zapytań, więc tym razem nie wywołamy modelu. Spróbuj ponownie za chwilę.";
