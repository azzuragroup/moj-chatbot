import "server-only";
import { getSupabase } from "./supabase";
import { nextWarsawMidnight, warsawDayStart } from "./rateLimitCore";
import {
  isLimitKind,
  LIMIT_EVENT_COOLDOWN_MS,
  dailyUsageAlerts,
  limitAlerts,
  shortReason,
  shouldLogLimit,
  topUsersByTokens,
  type EventRow,
  type SecurityEventKind,
  type UsageRow,
} from "./securityEventsCore";

export type { SecurityEventKind };

/**
 * Zdarzenia bezpieczeństwa (tabela security_events): każda blokada z warstw ochrony,
 * przekroczenie limitu i próba wejścia bez uprawnień administratora.
 * RLS bez polityk – zapis i odczyt tylko kluczem secret (getSupabase), wyłącznie na serwerze.
 * Zapisujemy rodzaj i krótki powód. Nigdy treść rozmowy, odrzuconej wiadomości ani dokumentu.
 * Kto: user_id i e-mail z zweryfikowanej sesji (nie z zapytania ani od modelu).
 *
 * Błąd zapisu nie zmienia odpowiedzi dla użytkownika – blokada działa i tak.
 */
export async function logSecurityEvent(
  user: { id: string; email: string | null } | null,
  kind: SecurityEventKind,
  reason: string,
): Promise<void> {
  const db = getSupabase();
  if (!db) return;
  try {
    // Limity: najwyżej jeden wpis na 10 minut dla jednej osoby i jednego rodzaju limitu.
    if (isLimitKind(kind) && user) {
      const since = new Date(Date.now() - LIMIT_EVENT_COOLDOWN_MS).toISOString();
      const { data, error } = await db
        .from("security_events")
        .select("created_at")
        .eq("user_id", user.id)
        .eq("kind", kind)
        .gte("created_at", since)
        .order("created_at", { ascending: false })
        .limit(1);
      if (error) {
        console.error("[zdarzenia] nie udało się sprawdzić ostatniego wpisu", error.code, error.message);
        return;
      }
      const last = data?.[0]?.created_at ? new Date(data[0].created_at as string) : null;
      if (!shouldLogLimit(last)) return;
    }
    const { error } = await db.from("security_events").insert({
      user_id: user?.id ?? null,
      user_email: user?.email ?? null,
      kind,
      reason: shortReason(reason),
    });
    if (error) console.error("[zdarzenia] nie udało się zapisać zdarzenia", error.code, error.message);
  } catch (error) {
    console.error("[zdarzenia] błąd zapisu", (error as Error)?.message);
  }
}

export type SecurityDashboard = {
  events: EventRow[];
  alerts: ReturnType<typeof limitAlerts>;
  top: ReturnType<typeof topUsersByTokens>;
  /** Osoby z co najmniej 80% dziennego limitu tokenów. */
  nearLimit: ReturnType<typeof dailyUsageAlerts>;
  /** Początek bieżącego dnia (północ czasu polskiego) i najbliższe odnowienie limitu. */
  dayStart: string;
  resetsAt: string;
};

/**
 * Dane panelu /admin/security: 50 ostatnich zdarzeń, dzisiejsze przekroczenia limitów
 * i top użytkowników według tokenów od północy czasu polskiego. Klucz secret – wołać tylko
 * po sprawdzeniu, że zalogowana osoba jest administratorem. null = nie udało się odczytać.
 */
export async function loadSecurityDashboard(dailyLimit: number, now: Date = new Date()): Promise<SecurityDashboard | null> {
  const db = getSupabase();
  if (!db) return null;
  const dayStart = warsawDayStart(now).toISOString();
  const [events, todayLimits, usage] = await Promise.all([
    db
      .from("security_events")
      .select("created_at, user_id, user_email, kind, reason")
      .order("created_at", { ascending: false })
      .limit(50),
    db
      .from("security_events")
      .select("created_at, user_id, user_email, kind, reason")
      .in("kind", ["limit godzinowy", "limit dzienny"])
      .gte("created_at", dayStart)
      .order("created_at", { ascending: false })
      .limit(1000),
    db
      .from("api_usage")
      .select("user_id, user_email, input_tokens, output_tokens")
      .gte("created_at", dayStart)
      .limit(10_000),
  ]);
  const failed = [events, todayLimits, usage].find((r) => r.error);
  if (failed?.error) {
    console.error("[panel bezpieczeństwa] nie udało się odczytać danych", failed.error.code, failed.error.message);
    return null;
  }
  return {
    events: (events.data ?? []) as EventRow[],
    alerts: limitAlerts((todayLimits.data ?? []) as EventRow[]),
    top: topUsersByTokens((usage.data ?? []) as UsageRow[]),
    nearLimit: dailyUsageAlerts((usage.data ?? []) as UsageRow[], dailyLimit),
    dayStart,
    resetsAt: nextWarsawMidnight(now).toISOString(),
  };
}
