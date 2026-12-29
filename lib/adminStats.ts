// Tylko serwer: import tego pliku w komponencie klienckim przerwie build (klucz secret nie trafi do przeglądarki).
import "server-only";
import { isAdminEmail } from "./admin";
import { estimateCost } from "./modelPrices";
import { warsawDayStart } from "./rateLimitCore";
import { logSecurityEvent } from "./securityEvents";
import { getSupabase } from "./supabase";
import {
  BAN_FOREVER,
  banDecision,
  buildDashboard,
  buildUserRows,
  lastDayKeys,
  periodLabel,
  type PeriodDays,
  warsawDateKey,
  type Account,
  type BanRequest,
  type ConversationRow,
  type DashboardData,
  type EventRow,
  type UsageRow,
  type UserRow,
} from "./adminStatsCore";

/**
 * Dane panelu administratora (/admin/dashboard, /admin/users) i blokada kont.
 * Świadomy wyjątek (AGENTS.md): klucz secret i API administracyjne Supabase Auth.
 * Wołać WYŁĄCZNIE po sprawdzeniu na serwerze, że zalogowana osoba jest w ADMIN_EMAILS
 * (requireAdmin w lib/adminAccess.ts). Z tabeli conversations czytamy tylko user_id i created_at –
 * nigdy tytułów ani wiadomości. Nie usuwamy kont i nie pokazujemy cudzych rozmów.
 */

type Db = NonNullable<ReturnType<typeof getSupabase>>;

const PAGE = 1000;
const MAX_PAGES = 50;

/** Wszystkie wiersze zapytania, stronami po 1000 (PostgREST zwraca najwyżej tyle naraz). null = błąd. */
async function allRows<T>(query: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: { code?: string; message: string } | null }>, label: string): Promise<T[] | null> {
  const rows: T[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const { data, error } = await query(page * PAGE, page * PAGE + PAGE - 1);
    if (error || !data) {
      console.error(`[panel] nie udało się odczytać: ${label}`, error?.code, error?.message);
      return null;
    }
    rows.push(...(data as T[]));
    if (data.length < PAGE) break;
  }
  return rows;
}

/** Początek najstarszego dnia okresu (północ czasu polskiego). */
function rangeStart(keys: string[]): Date {
  return warsawDayStart(new Date(`${keys[0]}T12:00:00Z`));
}

const USAGE_COLUMNS = "created_at, user_id, model, input_tokens, output_tokens";

/** withProducts: także produkty z katalogu (tylko pulpit; same identyfikatory, bez treści pytań). */
const usageSince = (db: Db, since: Date, withProducts = false) =>
  allRows<UsageRow>(
    (from, to) =>
      db
        .from("api_usage")
        .select(withProducts ? `${USAGE_COLUMNS}, catalog_products` : USAGE_COLUMNS)
        .gte("created_at", since.toISOString())
        .order("id", { ascending: true })
        .range(from, to),
    "api_usage",
  );

/**
 * Cztery metryki z 7 albo 30 dni, wykresy dzień po dniu i pytania o produkty z katalogu.
 * null = brak konfiguracji albo błąd odczytu.
 */
export async function loadAdminDashboard(days: PeriodDays = 7, now: Date = new Date()): Promise<DashboardData | null> {
  const db = getSupabase();
  if (!db) return null;
  const keys = lastDayKeys(now, days);
  const since = rangeStart(keys);
  const [usage, conversations] = await Promise.all([
    usageSince(db, since, true),
    allRows<ConversationRow>(
      (from, to) =>
        db
          .from("conversations")
          .select("created_at, user_id")
          .gte("created_at", since.toISOString())
          .order("id", { ascending: true })
          .range(from, to),
      "conversations",
    ),
  ]);
  if (!usage || !conversations) return null;
  return buildDashboard(keys, usage, conversations, estimateCost);
}

/** Wszystkie konta z Supabase Auth (API administracyjne, stronami po 1000). */
async function listAccounts(db: Db): Promise<Account[] | null> {
  const accounts: Account[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: PAGE });
    if (error) {
      console.error("[panel] nie udało się odczytać listy kont", error.status, error.message);
      return null;
    }
    for (const u of data.users) {
      accounts.push({
        id: u.id,
        email: u.email ?? null,
        created_at: u.created_at ?? null,
        last_sign_in_at: u.last_sign_in_at ?? null,
        banned_until: u.banned_until ?? null,
      });
    }
    if (!data.nextPage || data.users.length < PAGE) break;
  }
  return accounts;
}

export type AdminUsersData = { rows: UserRow[]; period: string; today: string };

/** Tabela kont: e-mail, daty, rozmowy, tokeny (7 dni i dziś), zablokowane próby (7 dni), stan konta. */
export async function loadAdminUsers(now: Date = new Date()): Promise<AdminUsersData | null> {
  const db = getSupabase();
  if (!db) return null;
  const keys = lastDayKeys(now);
  const since = rangeStart(keys);
  const [accounts, owners, usage, events] = await Promise.all([
    listAccounts(db),
    allRows<{ user_id: string | null }>(
      (from, to) => db.from("conversations").select("user_id").order("id", { ascending: true }).range(from, to),
      "conversations (właściciele)",
    ),
    usageSince(db, since),
    allRows<EventRow>(
      (from, to) =>
        db
          .from("security_events")
          .select("created_at, user_id, kind")
          .gte("created_at", since.toISOString())
          .order("id", { ascending: true })
          .range(from, to),
      "security_events",
    ),
  ]);
  if (!accounts || !owners || !usage || !events) return null;
  const today = warsawDateKey(now);
  return {
    rows: buildUserRows(accounts, owners.map((o) => o.user_id), usage, events, today, (e) => isAdminEmail(e), now),
    period: periodLabel(keys),
    today,
  };
}

export type AnswerReport = { id: number; createdAt: string; email: string | null; opis: string };

/** 50 najnowszych zgłoszeń błędnych odpowiedzi: opis wpisany przez osobę i jej e-mail z Supabase Auth. Bez treści rozmów. */
export async function loadAnswerReports(): Promise<AnswerReport[] | null> {
  const db = getSupabase();
  if (!db) return null;
  const { data, error } = await db
    .from("answer_reports")
    .select("id, created_at, user_id, opis")
    .order("created_at", { ascending: false })
    .limit(50);
  if (error || !data) {
    console.error("[panel] nie udało się odczytać: answer_reports", error?.code);
    return null;
  }
  if (!data.length) return [];
  const emails = new Map(((await listAccounts(db)) ?? []).map((a) => [a.id, a.email]));
  return data.map((r) => ({
    id: r.id as number,
    createdAt: r.created_at as string,
    email: emails.get(r.user_id as string) ?? null,
    opis: String(r.opis),
  }));
}

export type BanOutcome = { ok: true; banned: boolean; email: string | null } | { ok: false; status: number; message: string };

/**
 * Blokada albo odblokowanie konta – blokada wbudowana w Supabase Auth (ban_duration).
 * Identyfikator z przeglądarki sprawdzamy w Supabase (konto musi istnieć), a e-mail celu bierzemy
 * z Supabase, nie z zapytania. Nie wolno zablokować siebie ani adresu z ADMIN_EMAILS.
 * Każdą zmianę zapisujemy w security_events: kto (administrator), kogo i kiedy (created_at).
 */
export async function setAccountBan(admin: { id: string; email: string | null }, req: BanRequest): Promise<BanOutcome> {
  const db = getSupabase();
  if (!db) return { ok: false, status: 500, message: "Brak konfiguracji serwera: uzupełnij SUPABASE_URL, SUPABASE_SECRET_KEY." };

  const { data: found, error: findError } = await db.auth.admin.getUserById(req.userId);
  if (findError || !found?.user) {
    return { ok: false, status: 404, message: "Nie znaleziono takiego konta." };
  }
  const target = { id: found.user.id, email: found.user.email ?? null };
  const decision = banDecision(admin, target, req.action, (e) => isAdminEmail(e));
  if (!decision.ok) return decision;

  const ban = req.action === "zablokuj";
  const { error } = await db.auth.admin.updateUserById(target.id, { ban_duration: ban ? BAN_FOREVER : "none" });
  if (error) {
    console.error("[panel] nie udało się zmienić blokady konta", error.status, error.message);
    return { ok: false, status: 502, message: "Supabase nie zmienił stanu konta. Spróbuj ponownie." };
  }

  await logSecurityEvent(
    admin,
    ban ? "blokada konta" : "odblokowanie konta",
    `${ban ? "zablokował(a)" : "odblokował(a)"} konto ${target.email ?? "bez e-maila"} (id ${target.id})`,
  );
  return { ok: true, banned: ban, email: target.email };
}
