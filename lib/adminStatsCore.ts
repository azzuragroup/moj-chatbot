/**
 * Panel administratora – czyste funkcje (bez sieci, bazy i importów lokalnych), testowane w Node.
 * Odczyt danych i blokada kont: lib/adminStats.ts (tylko serwer, tylko po sprawdzeniu ADMIN_EMAILS).
 */
import { z } from "zod";

export const DAYS = 7;

/** Okresy do wyboru na pulpicie: 7 albo 30 dni (adres ?okres=30). */
export const PERIODS = [7, 30] as const;
export type PeriodDays = (typeof PERIODS)[number];

/** Okres z adresu – tylko „30” zmienia domyślne 7 dni; każda inna wartość to 7. */
export function parsePeriod(raw: string | string[] | undefined): PeriodDays {
  return raw === "30" ? 30 : 7;
}

/** Polska odmiana liczebnika: 1 wywołanie, 2–4 wywołania, 5+ wywołań (12–14 wywołań, 22 wywołania). */
export function plural(n: number, one: string, few: string, many: string): string {
  const abs = Math.abs(n);
  if (abs === 1) return one;
  const tens = abs % 100;
  const units = abs % 10;
  return units >= 2 && units <= 4 && (tens < 12 || tens > 14) ? few : many;
}

/** Zdarzenia zapisywane przez sam panel – nie są „zablokowanymi próbami” użytkownika. */
export const ADMIN_EVENT_KINDS = ["blokada konta", "odblokowanie konta"] as const;

const warsawKey = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Warsaw",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Dzień w czasie polskim, np. „2026-12-08”. */
export function warsawDateKey(date: Date | string): string {
  return warsawKey.format(typeof date === "string" ? new Date(date) : date);
}

/** Klucze ostatnich dni (domyślnie 7, czas polski), od najstarszego do dzisiaj. Liczone na kalendarzu – bez kłopotów ze zmianą czasu. */
export function lastDayKeys(now: Date, days = DAYS): string[] {
  const [y, m, d] = warsawDateKey(now).split("-").map(Number);
  return Array.from({ length: days }, (_, i) => new Date(Date.UTC(y, m - 1, d - (days - 1 - i))).toISOString().slice(0, 10));
}

const shortDay = new Intl.DateTimeFormat("pl-PL", { timeZone: "UTC", weekday: "short", day: "numeric", month: "numeric" });
const compactDay = new Intl.DateTimeFormat("pl-PL", { timeZone: "UTC", day: "numeric", month: "numeric" });
const titleDay = new Intl.DateTimeFormat("pl-PL", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" });

/** Podpis dnia na osi wykresu: „pon., 7.12” (7 dni) albo krótko „7.12” (30 dni – mniej miejsca). */
export function dayLabel(key: string, compact = false): string {
  return (compact ? compactDay : shortDay).format(new Date(`${key}T12:00:00Z`));
}

/** Pełna nazwa dnia do podpowiedzi i tabeli, np. „poniedziałek, 7 grudnia”. */
export function dayTitle(key: string): string {
  return titleDay.format(new Date(`${key}T12:00:00Z`));
}

const longDay = new Intl.DateTimeFormat("pl-PL", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" });

/** Okres, np. „2–8 grudnia 2026” albo „28 listopada – 4 grudnia 2026”. */
export function periodLabel(keys: string[]): string {
  const first = longDay.format(new Date(`${keys[0]}T12:00:00Z`));
  const last = longDay.format(new Date(`${keys[keys.length - 1]}T12:00:00Z`));
  const [fd, fm, fy] = first.split(" ");
  const [ld, lm, ly] = last.split(" ");
  if (fy === ly && fm === lm) return `${fd}–${ld} ${lm} ${ly}`;
  if (fy === ly) return `${fd} ${fm} – ${ld} ${lm} ${ly}`;
  return `${first} – ${last}`;
}

export type UsageRow = {
  created_at: string;
  user_id: string;
  model: string | null;
  input_tokens: number | null;
  output_tokens: number | null;
  /** Produkty z katalogu wskazane z nazwy albo marki w tym pytaniu (tylko pulpit czyta tę kolumnę). */
  catalog_products?: string[] | null;
};
export type ConversationRow = { created_at: string; user_id: string | null };
export type EventRow = { created_at: string; user_id: string | null; kind: string };

export type CostFn = (model: string | null, input: number, output: number) => number | null;

export type DayPoint = {
  day: string;
  label: string;
  title: string;
  users: number;
  conversations: number;
  tokens: number;
  inputTokens: number;
  outputTokens: number;
  /** Szacunek z wywołań z ceną; dzień bez wywołań = 0. */
  cost: number;
  /** Wywołania z tokenami, ale bez ceny modelu (nie wliczone do kosztu). */
  unpriced: number;
};

/** Od tego dnia (czas polski) czat zapisuje produkty z katalogu wskazane z nazwy albo marki. */
export const PRODUCTS_COUNTED_SINCE = "2026-12-10";
export const TOP_PRODUCTS = 5;

export type ProductCount = { slug: string; questions: number };

export type DashboardData = {
  days: DayPoint[];
  period: string;
  /** Piąta metryka, osobno od czterech głównych: pytania w czacie o produkty wskazane z nazwy albo marki. */
  products: {
    questions: number;
    top: ProductCount[];
  };
  totals: {
    users: number;
    conversations: number;
    tokens: number;
    inputTokens: number;
    outputTokens: number;
    /** null = nie da się policzyć (są wywołania z tokenami, ale żadne nie ma ceny). */
    cost: number | null;
    unpriced: number;
    calls: number;
  };
};

/**
 * Cztery metryki z wybranego okresu (7 albo 30 dni), dzień po dniu (czas polski). Dzień bez danych ma zera.
 * - użytkownicy: różne osoby z co najmniej jednym wywołaniem modelu (api_usage),
 * - rozmowy: nowe rozmowy (conversations.created_at),
 * - tokeny: wejście (input_tokens) i wyjście (output_tokens) osobno oraz razem (api_usage),
 * - koszty: szacunek z tokenów i cennika (lib/modelPrices.ts); wywołania bez ceny liczone osobno.
 * Osobno (nie zmienia czterech liczb): pytania o produkty z katalogu wskazane z nazwy albo marki
 * (api_usage.catalog_products) i 5 najczęściej sprawdzanych produktów.
 */
export function buildDashboard(keys: string[], usage: UsageRow[], conversations: ConversationRow[], cost: CostFn): DashboardData {
  const byDay = new Map(
    keys.map((k) => [k, { users: new Set<string>(), conversations: 0, inputTokens: 0, outputTokens: 0, cost: 0, unpriced: 0 }]),
  );
  const allUsers = new Set<string>();
  let tokenCalls = 0;
  let pricedCalls = 0;
  let unpricedTotal = 0;

  for (const r of usage) {
    const day = byDay.get(warsawDateKey(r.created_at));
    if (!day) continue;
    const input = Number(r.input_tokens ?? 0);
    const output = Number(r.output_tokens ?? 0);
    day.users.add(r.user_id);
    allUsers.add(r.user_id);
    day.inputTokens += input;
    day.outputTokens += output;
    if (input + output > 0) tokenCalls++;
    const c = cost(r.model, input, output);
    if (c === null) {
      day.unpriced++;
      unpricedTotal++;
    } else {
      day.cost += c;
      if (input + output > 0) pricedCalls++;
    }
  }
  for (const c of conversations) {
    const day = byDay.get(warsawDateKey(c.created_at));
    if (day) day.conversations++;
  }

  // Pytania o produkty: wiersz czatu z co najmniej jednym produktem; produkt liczy się raz na pytanie.
  let productQuestions = 0;
  const perProduct = new Map<string, number>();
  for (const r of usage) {
    if (!byDay.has(warsawDateKey(r.created_at)) || !Array.isArray(r.catalog_products)) continue;
    const slugs = new Set(r.catalog_products.filter((s) => typeof s === "string" && s.length > 0));
    if (slugs.size === 0) continue;
    productQuestions++;
    for (const slug of slugs) perProduct.set(slug, (perProduct.get(slug) ?? 0) + 1);
  }
  const top = [...perProduct]
    .map(([slug, questions]) => ({ slug, questions }))
    .sort((a, b) => b.questions - a.questions || a.slug.localeCompare(b.slug))
    .slice(0, TOP_PRODUCTS);

  const compact = keys.length > DAYS;
  const days = keys.map((k) => {
    const d = byDay.get(k)!;
    return {
      day: k,
      label: dayLabel(k, compact),
      title: dayTitle(k),
      users: d.users.size,
      conversations: d.conversations,
      tokens: d.inputTokens + d.outputTokens,
      inputTokens: d.inputTokens,
      outputTokens: d.outputTokens,
      cost: d.cost,
      unpriced: d.unpriced,
    };
  });
  const totalCost = days.reduce((s, d) => s + d.cost, 0);
  return {
    days,
    period: periodLabel(keys),
    products: { questions: productQuestions, top },
    totals: {
      users: allUsers.size,
      conversations: days.reduce((s, d) => s + d.conversations, 0),
      tokens: days.reduce((s, d) => s + d.tokens, 0),
      inputTokens: days.reduce((s, d) => s + d.inputTokens, 0),
      outputTokens: days.reduce((s, d) => s + d.outputTokens, 0),
      cost: tokenCalls > 0 && pricedCalls === 0 ? null : totalCost,
      unpriced: unpricedTotal,
      calls: usage.length,
    },
  };
}

// ---------- Użytkownicy ----------

export type Account = {
  id: string;
  email: string | null;
  created_at: string | null;
  last_sign_in_at: string | null;
  banned_until: string | null;
};

export type UserRow = {
  id: string;
  email: string | null;
  createdAt: string | null;
  lastSignInAt: string | null;
  conversations: number;
  tokens7: number;
  tokensToday: number;
  blockedAttempts: number;
  banned: boolean;
  isAdmin: boolean;
};

/** Czy konto jest teraz zablokowane (banned_until w przyszłości). */
export function isBanned(bannedUntil: string | null | undefined, now: Date): boolean {
  if (!bannedUntil) return false;
  const t = Date.parse(bannedUntil);
  return Number.isFinite(t) && t > now.getTime();
}

/** Wiersze tabeli kont: rozmowy (wszystkie), tokeny z 7 dni i z dziś, zablokowane próby z 7 dni, stan konta. */
export function buildUserRows(
  accounts: Account[],
  conversationOwners: (string | null)[],
  usage7: UsageRow[],
  events7: EventRow[],
  todayKey: string,
  isAdminEmail: (email: string | null) => boolean,
  now: Date,
): UserRow[] {
  const conv = new Map<string, number>();
  for (const id of conversationOwners) if (id) conv.set(id, (conv.get(id) ?? 0) + 1);
  const tokens7 = new Map<string, number>();
  const tokensToday = new Map<string, number>();
  for (const r of usage7) {
    const t = Number(r.input_tokens ?? 0) + Number(r.output_tokens ?? 0);
    tokens7.set(r.user_id, (tokens7.get(r.user_id) ?? 0) + t);
    if (warsawDateKey(r.created_at) === todayKey) tokensToday.set(r.user_id, (tokensToday.get(r.user_id) ?? 0) + t);
  }
  const blocked = new Map<string, number>();
  for (const e of events7) {
    if (!e.user_id || (ADMIN_EVENT_KINDS as readonly string[]).includes(e.kind)) continue;
    blocked.set(e.user_id, (blocked.get(e.user_id) ?? 0) + 1);
  }
  return accounts.map((a) => ({
    id: a.id,
    email: a.email,
    createdAt: a.created_at,
    lastSignInAt: a.last_sign_in_at,
    conversations: conv.get(a.id) ?? 0,
    tokens7: tokens7.get(a.id) ?? 0,
    tokensToday: tokensToday.get(a.id) ?? 0,
    blockedAttempts: blocked.get(a.id) ?? 0,
    banned: isBanned(a.banned_until, now),
    isAdmin: isAdminEmail(a.email),
  }));
}

export const SORTS = {
  tokeny7: "tokeny z 7 dni",
  tokenyDzis: "tokeny z dziś",
  rozmowy: "rozmowy",
  proby: "zablokowane próby",
  email: "e-mail",
  zalozone: "data założenia",
} as const;
export type SortKey = keyof typeof SORTS;
export type UsersQuery = { q: string; sort: SortKey; dir: "asc" | "desc" };

/** Parametry z adresu (?q=&sort=&kierunek=) – tylko znane wartości, reszta domyślna. */
export function parseUsersQuery(params: Record<string, string | string[] | undefined>): UsersQuery {
  const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");
  const q = one(params.q).trim().toLowerCase().slice(0, 100);
  const sortRaw = one(params.sort);
  const sort: SortKey = sortRaw in SORTS ? (sortRaw as SortKey) : "tokeny7";
  const dirRaw = one(params.kierunek);
  const dir = dirRaw === "rosnaco" ? "asc" : dirRaw === "malejaco" ? "desc" : sort === "email" ? "asc" : "desc";
  return { q, sort, dir };
}

/** Wyszukiwanie po e-mailu i sortowanie (przy remisie – e-mail alfabetycznie). */
export function filterAndSort(rows: UserRow[], { q, sort, dir }: UsersQuery): UserRow[] {
  const value = (r: UserRow): number | string => {
    switch (sort) {
      case "tokeny7":
        return r.tokens7;
      case "tokenyDzis":
        return r.tokensToday;
      case "rozmowy":
        return r.conversations;
      case "proby":
        return r.blockedAttempts;
      case "zalozone":
        return r.createdAt ? Date.parse(r.createdAt) : 0;
      case "email":
        return (r.email ?? "").toLowerCase();
    }
  };
  const sign = dir === "asc" ? 1 : -1;
  return rows
    .filter((r) => !q || (r.email ?? "").toLowerCase().includes(q))
    .sort((a, b) => {
      const va = value(a);
      const vb = value(b);
      const cmp = typeof va === "string" ? va.localeCompare(vb as string, "pl") : va - (vb as number);
      return cmp !== 0 ? sign * cmp : (a.email ?? "").localeCompare(b.email ?? "", "pl");
    });
}

// ---------- Blokada konta ----------

export const banRequestSchema = z.object({
  userId: z.string().uuid("Nieprawidłowy identyfikator konta."),
  action: z.enum(["zablokuj", "odblokuj"], { error: "Nieznana akcja." }),
});
export type BanRequest = z.infer<typeof banRequestSchema>;

/** Blokada na „zawsze” (100 lat) – Supabase przyjmuje czas w godzinach; „none” zdejmuje blokadę. */
export const BAN_FOREVER = "876000h";

/**
 * Czy administrator może wykonać akcję na tym koncie. Blokować nie wolno siebie
 * ani żadnego adresu z ADMIN_EMAILS (odblokować – wolno).
 */
export function banDecision(
  admin: { id: string },
  target: { id: string; email: string | null },
  action: BanRequest["action"],
  isAdminEmail: (email: string | null) => boolean,
): { ok: true } | { ok: false; status: 400; message: string } {
  if (action === "zablokuj" && target.id === admin.id) {
    return { ok: false, status: 400, message: "Nie możesz zablokować własnego konta." };
  }
  if (action === "zablokuj" && isAdminEmail(target.email)) {
    return { ok: false, status: 400, message: "Nie można zablokować konta administratora (adres z ADMIN_EMAILS)." };
  }
  return { ok: true };
}
