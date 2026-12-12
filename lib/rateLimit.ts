import "server-only";
import { getSupabase } from "./supabase";
import {
  checkLimitWith,
  createUsageRecorder,
  dailyTokenLimit,
  limitPerHour,
  LIMIT_UNAVAILABLE,
  type UsageRecorder,
  type UsageStore,
} from "./rateLimitCore";
import { logSecurityEvent } from "./securityEvents";

export type { UsageRecorder };

/**
 * Limity (warstwa 3): jeden wspólny licznik dla wszystkich miejsc, w których zalogowana
 * osoba wywołuje model albo płatną usługę (czat i analiza, misje, triage, obraz z narzędzia
 * agenta, dodawanie dokumentów, podsumowanie na dashboardzie, porównanie, szkice w planerze).
 *
 * Tabela api_usage: jeden wiersz na zapytanie w granicach limitów. Po wywołaniu modelu
 * uzupełniamy w nim model oraz tokeny wejściowe i wyjściowe (UsageRecorder) – liczby
 * z informacji o użyciu, którą zwraca AI SDK. W czacie dopisujemy też identyfikatory produktów
 * z katalogu wskazanych z nazwy albo marki (catalog_products) – bez treści pytania.
 * - limit godzinowy: liczba wierszy tej osoby z ostatnich 60 minut (RATE_LIMIT_PER_HOUR, domyślnie 50),
 * - limit dzienny: suma tokenów tej osoby od północy czasu polskiego (DAILY_TOKEN_LIMIT, domyślnie 10 000).
 * Tabela ma RLS bez polityk, więc czytamy ją i zapisujemy kluczem secret (getSupabase) –
 * tylko tutaj i w panelu /admin/security, zawsze po sprawdzeniu logowania (wyjątek w AGENTS.md).
 *
 * Logika (progi, osobne liczniki dla każdego konta, odmowa przy awarii) jest w
 * checkLimitWith() w lib/rateLimitCore.ts i ma testy w tests/rate-limit.test.mjs.
 */

export type UsageUser = { id: string; email: string | null };

export type RateLimitResult =
  | { ok: true; usage: UsageRecorder }
  | { ok: false; status: 403 | 429 | 503; message: string };

export const ACCOUNT_BANNED =
  "To konto jest zablokowane, więc asystent teraz nie odpowie. Jeśli to pomyłka, napisz do administratora aplikacji.";

/**
 * Blokada konta z panelu (/admin/users) działa od razu dla wszystkiego, co płaci za model:
 * Supabase Auth odmawia tylko nowych tokenów sesji, a ważny token działa do wygaśnięcia
 * (domyślnie do godziny). Dlatego przed każdym liczeniem limitu sprawdzamy stan konta
 * w Supabase Auth. Nie da się sprawdzić – odmawiamy (tak jak przy niedostępnym liczniku).
 */
async function bannedState(db: Db, userId: string): Promise<"banned" | "ok" | "unknown"> {
  const { data, error } = await db.auth.admin.getUserById(userId);
  if (error || !data?.user) {
    console.error("[limit] nie udało się sprawdzić stanu konta", error?.status, error?.message);
    return "unknown";
  }
  const until = data.user.banned_until ? Date.parse(data.user.banned_until) : NaN;
  return Number.isFinite(until) && until > Date.now() ? "banned" : "ok";
}

type Db = NonNullable<ReturnType<typeof getSupabase>>;

/** Licznik w tabeli api_usage. */
function apiUsageStore(db: Db, user: UsageUser): UsageStore {
  return {
    async recent(userId, since, max) {
      const { data, error } = await db
        .from("api_usage")
        .select("created_at")
        .eq("user_id", userId)
        .gt("created_at", since.toISOString())
        .order("created_at", { ascending: true })
        .limit(max);
      if (error || !data) {
        console.error("[limit] nie udało się odczytać licznika", error?.code, error?.message);
        return null;
      }
      return data.map((r) => new Date(r.created_at as string));
    },
    async tokensSince(userId, since) {
      const { data, error } = await db
        .from("api_usage")
        .select("input_tokens, output_tokens")
        .eq("user_id", userId)
        .gte("created_at", since.toISOString())
        .limit(10_000);
      if (error || !data) {
        console.error("[limit] nie udało się odczytać tokenów z dzisiaj", error?.code, error?.message);
        return null;
      }
      return data.reduce((sum, r) => sum + Number(r.input_tokens ?? 0) + Number(r.output_tokens ?? 0), 0);
    },
    async record({ userId, email, endpoint, model }) {
      const { data, error } = await db
        .from("api_usage")
        .insert({ user_id: userId, user_email: email, endpoint, model, input_tokens: 0, output_tokens: 0 })
        .select("id")
        .single();
      if (error || !data) {
        console.error("[limit] nie udało się zapisać wywołania", error?.code, error?.message);
        return null;
      }
      return Number(data.id);
    },
    limitHit: (kind, reason) => logSecurityEvent(user, kind, reason),
  };
}

/**
 * Uzupełnia w wierszu api_usage model i tokeny po wywołaniu modelu, a w czacie także
 * produkty z katalogu wskazane z nazwy albo marki (catalog_products – same identyfikatory).
 */
function usageWriter(db: Db, usageId: number) {
  return createUsageRecorder(
    async ({ model, inputTokens, outputTokens }) => {
      const { error } = await db
        .from("api_usage")
        .update({ ...(model ? { model } : {}), input_tokens: inputTokens, output_tokens: outputTokens })
        .eq("id", usageId);
      if (error) console.error("[limit] nie udało się zapisać tokenów", error.code, error.message);
    },
    async (slugs) => {
      const { error } = await db.from("api_usage").update({ catalog_products: slugs }).eq("id", usageId);
      if (error) console.error("[limit] nie udało się zapisać produktów z katalogu", error.code, error.message);
    },
  );
}

/**
 * Sprawdza oba limity (godzinowy i dzienny) przed wywołaniem modelu i zapisuje wiersz w api_usage.
 * Przy zgodzie zwraca `usage` – po wywołaniu modelu dopisz w nim użycie: usage.add(model, wynik.usage).
 */
export async function checkRateLimit(user: UsageUser, endpoint: string, model?: string | null): Promise<RateLimitResult> {
  const db = getSupabase();
  if (!db) return { ok: false, status: 503, message: LIMIT_UNAVAILABLE };
  const state = await bannedState(db, user.id);
  if (state === "unknown") return { ok: false, status: 503, message: LIMIT_UNAVAILABLE };
  if (state === "banned") {
    await logSecurityEvent(user, "brak dostępu", `zablokowane konto: próba użycia ${endpoint}`);
    return { ok: false, status: 403, message: ACCOUNT_BANNED };
  }
  const limits = {
    perHour: limitPerHour(process.env.RATE_LIMIT_PER_HOUR),
    dailyTokens: dailyTokenLimit(process.env.DAILY_TOKEN_LIMIT),
  };
  const decision = await checkLimitWith(apiUsageStore(db, user), user, endpoint, model ?? null, limits);
  if (!decision.ok) return decision;
  return { ok: true, usage: usageWriter(db, decision.usageId) };
}

/** Odmowa jako tekst (czat: okno rozmowy pokazuje treść odpowiedzi serwera). */
export function limitTextResponse(decision: Extract<RateLimitResult, { ok: false }>) {
  return new Response(decision.message, { status: decision.status });
}

/** Odmowa jako JSON { ok: false, message } (formularze: triage, misje, dashboard, planer, baza wiedzy). */
export function limitJsonResponse(decision: Extract<RateLimitResult, { ok: false }>, extra: Record<string, unknown> = {}) {
  return Response.json({ ok: false, message: decision.message, ...extra }, { status: decision.status });
}
