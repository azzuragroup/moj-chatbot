// Tylko serwer: import tego pliku w komponencie klienckim przerwie build.
import "server-only";
import { APICallError, generateText } from "ai";
import { mentionsOmittedBrand } from "./omittedBrands";
import { getCurrency } from "./currency";
import { describeModelError } from "./images";
import { getBriefingModel } from "./model";
import { getIndustryNews } from "./news";
import { BRIEFING_INSTRUCTIONS } from "./prompt";
import { getSupabase } from "./supabase";
import { warsawToday } from "./travelHelpers";
import { getWeather } from "./weather";
import {
  BRIEFING_CITY,
  BRIEFING_CURRENCIES,
  BRIEFING_NEWS_LIMIT,
  BRIEFING_NEWS_EXCLUDED_SOURCES,
  BRIEFING_NEWS_EXCLUDED_WORDS,
  BRIEFING_NEWS_KEYWORDS,
  BRIEFING_NEWS_QUERIES,
  BRIEFING_NEWS_SECTION,
  briefingStatus,
  buildBriefingPrompt,
  checkSummary,
  formatBriefing,
  formatBriefingError,
  simulatedOutageMessage,
  type BriefingSources,
  type BriefingStatus,
  type BriefingTrigger,
  type SourceOutage,
} from "./briefingCore";

/**
 * Jedno wywołanie modelu trwa zwykle kilka sekund. Endpoint ma 60 s (maxDuration), a pobieranie
 * danych najwyżej 10 s (limit każdego źródła), więc dwie próby po 20 s mieszczą się z zapasem.
 */
const ATTEMPT_TIMEOUT_MS = 20_000;
const MAX_ATTEMPTS = 2;

export type Briefing = {
  id: number;
  created_at: string;
  content: string;
  status: string;
  trigger_type: string;
  sources: BriefingSources | Record<string, unknown> | null;
  event_id: string | null;
};

/** briefing przy błędzie: zapisany wpis ze statusem „błąd” (żadne źródło nie odpowiedziało). */
export type BriefingOutcome =
  | { ok: true; briefing: Briefing }
  | { ok: false; status: number; message: string; briefing?: Briefing };

/** Nazwy brakujących zmiennych (bez wartości). */
export function missingBriefingEnv(): string[] {
  const has = (name: string) => Boolean(process.env[name]?.trim());
  const missing = ["OPENROUTER_API_KEY", "SUPABASE_URL", "SUPABASE_SECRET_KEY"].filter((n) => !has(n));
  if (!has("OPENROUTER_BRIEFING_MODEL") && !has("OPENROUTER_MODEL")) missing.push("OPENROUTER_MODEL");
  return missing;
}

/**
 * Dane z trzech źródeł naraz. Żadna z tych funkcji nie rzuca błędu – braki opisuje pole „blad”.
 * Źródło z listy outages nie jest pytane – zwraca symulowaną awarię (tylko do testów lokalnych).
 */
async function collectSources(now: Date, outages: SourceOutage[]): Promise<BriefingSources> {
  const pobrano = now.toISOString();
  const down = (source: SourceOutage) => (outages.includes(source) ? { blad: simulatedOutageMessage(source), pobrano } : null);
  const [pogoda, waluty, prasowka] = await Promise.all([
    down("pogoda") ?? getWeather(BRIEFING_CITY, fetch, () => now, warsawToday(now)),
    Promise.all(BRIEFING_CURRENCIES.map((code) => down("kursy") ?? getCurrency(code))),
    down("wiadomosci")
      ? { temat: BRIEFING_NEWS_SECTION, zapytania: BRIEFING_NEWS_QUERIES, ...down("wiadomosci")! }
      : getIndustryNews(
          BRIEFING_NEWS_SECTION,
          BRIEFING_NEWS_QUERIES,
          BRIEFING_NEWS_KEYWORDS,
          BRIEFING_NEWS_LIMIT,
          fetch,
          () => now,
          BRIEFING_NEWS_EXCLUDED_SOURCES,
          BRIEFING_NEWS_EXCLUDED_WORDS,
        ),
  ]);
  // Wiadomości o pominiętej marce nie trafiają ani do modelu, ani do briefingu.
  const news = "wiadomosci" in prasowka ? { ...prasowka, wiadomosci: prasowka.wiadomosci.filter((n) => !mentionsOmittedBrand(`${n.tytul} ${n.link}`)) } : prasowka;
  return { data: now.toISOString(), pogoda, waluty, prasowka: news };
}

/** Podsumowanie modelu (4–5 zdań). Przy złym kształcie odpowiedzi jedna poprawka. */
async function writeSummary(sources: BriefingSources): Promise<{ ok: true; text: string } | { ok: false; message: string }> {
  const model = getBriefingModel();
  if (!model) return { ok: false, message: "Brak konfiguracji modelu (OPENROUTER_API_KEY, OPENROUTER_MODEL)." };

  const prompt = buildBriefingPrompt(sources);
  let problem = "";
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const result = await generateText({
        model,
        instructions: BRIEFING_INSTRUCTIONS,
        prompt: problem ? `${prompt}\n\nPoprzednia odpowiedź była niepoprawna (${problem}). Napisz ją jeszcze raz.` : prompt,
        // Limit obejmuje też „myślenie” modelu – niskie rozumowanie i zapas na sam tekst.
        reasoning: "low",
        maxOutputTokens: 2000,
        maxRetries: 1,
        timeout: { totalMs: ATTEMPT_TIMEOUT_MS },
      });
      const checked = mentionsOmittedBrand(result.text) ? { ok: false as const, problem: "nazwa konkurencyjnej marki" } : checkSummary(result.text);
      // Diagnostyka: tylko liczby i opis problemu, bez treści.
      console.info("[briefing]", { proba: attempt, koniec: result.finishReason, problem: checked.ok ? null : checked.problem });
      if (checked.ok && result.finishReason === "stop") return checked;
      problem = checked.ok ? "odpowiedź została przerwana" : checked.problem;
    } catch (error) {
      if (APICallError.isInstance(error)) {
        return { ok: false, message: describeModelError(error.statusCode, `${error.message} ${error.responseBody ?? ""}`, "chat") };
      }
      const name = (error as { name?: string } | null)?.name;
      if (name === "TimeoutError" || name === "AbortError") {
        problem = `brak odpowiedzi w ciągu ${ATTEMPT_TIMEOUT_MS / 1000} sekund`;
        continue;
      }
      console.error("[briefing] błąd modelu", (error as Error | null)?.message);
      return { ok: false, message: "Nie udało się przygotować podsumowania. Spróbuj ponownie." };
    }
  }
  return { ok: false, message: `Model nie przygotował poprawnego podsumowania (${problem}). Spróbuj ponownie.` };
}

/**
 * Tworzy poranny briefing: pogoda i kursy (te same funkcje co narzędzia agenta, ale bez
 * rozmowy), prasówka z Google News, podsumowanie modelu i zapis w tabeli briefings.
 * - wszystkie źródła odpowiedziały → status „ok”;
 * - część źródeł nie odpowiedziała → briefing z tego, co jest, status „częściowy” i lista braków;
 * - żadne źródło → wiersz ze statusem „błąd” i opisem przyczyn, bez wywołania modelu;
 * - model zawiódł → nic nie zapisuje i zwraca błąd po polsku.
 * outages: symulowane awarie źródeł (tylko tryb deweloperski – pilnuje tego endpoint). Nigdy nie rzuca.
 */
export async function createBriefing(trigger: BriefingTrigger, outages: SourceOutage[] = []): Promise<BriefingOutcome> {
  const missing = missingBriefingEnv();
  if (missing.length > 0) {
    return { ok: false, status: 500, message: `Brak konfiguracji serwera: uzupełnij ${missing.join(", ")}.` };
  }

  const sources = await collectSources(new Date(), outages);
  const status = briefingStatus(sources);

  if (status === "błąd") {
    const saved = await saveBriefing(formatBriefingError(sources), trigger, sources, "błąd");
    if (!saved.ok) return saved;
    return {
      ok: false,
      status: 502,
      message: `Żadne źródło nie odpowiedziało (pogoda, kursy NBP, Google News). Zapisano wpis nr ${saved.briefing.id} ze statusem „błąd” – bez wywołania modelu.`,
      briefing: saved.briefing,
    };
  }

  const summary = await writeSummary(sources);
  if (!summary.ok) return { ok: false, status: 502, message: summary.message };

  return saveBriefing(formatBriefing(summary.text, sources), trigger, sources, status);
}

const COLUMNS = "id, created_at, content, status, trigger_type, sources, event_id";

/** Status wpisu z webhooka, zanim model skończy notatkę. */
export const PENDING_STATUS = "w toku";
const PENDING_CONTENT = "Notatka w przygotowaniu…";
/** Wpis „w toku” starszy niż limit endpointu (60 s) z zapasem = przerwane wywołanie, można je powtórzyć. */
const STALE_PENDING_MS = 2 * 60_000;
/** Kod Postgres: naruszenie unikalności (indeks briefings_event_id_key). */
const UNIQUE_VIOLATION = "23505";

const NO_DB = { ok: false as const, status: 500, message: "Brak konfiguracji serwera: uzupełnij SUPABASE_URL, SUPABASE_SECRET_KEY." };

/**
 * Zapis w tabeli briefings. Świadomy wyjątek: klucz secret (zob. AGENTS.md),
 * bo briefing i notatki z webhooka są wspólne i tworzy je automat bez zalogowanej osoby.
 */
export async function saveBriefing(
  content: string,
  trigger: BriefingTrigger,
  sources: unknown,
  status: BriefingStatus = "ok",
): Promise<BriefingOutcome> {
  const db = getSupabase();
  if (!db) return NO_DB;
  const { data, error } = await db
    .from("briefings")
    .insert({ content, status, trigger_type: trigger, sources })
    .select(COLUMNS)
    .single();
  if (error || !data) {
    console.error("[briefings] zapis w bazie", error?.code, error?.message);
    return { ok: false, status: 500, message: "Raport powstał, ale nie udało się zapisać go w bazie. Spróbuj ponownie." };
  }
  return { ok: true, briefing: data as Briefing };
}

export type WebhookClaim =
  | { kind: "claimed"; briefing: Briefing }
  | { kind: "duplicate"; briefing: Briefing }
  | { kind: "error"; message: string };

async function findByEventId(eventId: string): Promise<Briefing | null | "error"> {
  const db = getSupabase();
  if (!db) return "error";
  const { data, error } = await db.from("briefings").select(COLUMNS).eq("event_id", eventId).maybeSingle();
  if (error) {
    console.error("[briefings] szukanie zdarzenia", error.code, error.message);
    return "error";
  }
  return (data as Briefing | null) ?? null;
}

/**
 * Rezerwuje event_id, ZANIM wywołamy model: wstawia wpis „w toku” z event_id.
 * Unikalny indeks briefings_event_id_key przepuszcza tylko jeden taki wpis, więc z dwóch
 * jednoczesnych, identycznych zdarzeń tylko jedno dostaje „claimed” (i jedno wywołanie modelu),
 * a drugie – „duplicate” z numerem istniejącego wpisu. Wpis „w toku” starszy niż 2 minuty
 * to przerwane wywołanie (np. limit czasu na Vercel) – usuwamy go i rezerwujemy jeszcze raz.
 */
export async function claimWebhookEvent(eventId: string, sources: unknown): Promise<WebhookClaim> {
  const db = getSupabase();
  if (!db) return { kind: "error", message: NO_DB.message };

  for (let attempt = 1; attempt <= 2; attempt++) {
    const { data, error } = await db
      .from("briefings")
      .insert({ content: PENDING_CONTENT, status: PENDING_STATUS, trigger_type: "webhook", sources, event_id: eventId })
      .select(COLUMNS)
      .single();
    if (!error && data) return { kind: "claimed", briefing: data as Briefing };
    if (error?.code !== UNIQUE_VIOLATION) {
      console.error("[briefings] rezerwacja zdarzenia", error?.code, error?.message);
      return { kind: "error", message: "Nie udało się zapisać zdarzenia w bazie. Spróbuj ponownie." };
    }

    const existing = await findByEventId(eventId);
    if (existing === "error") return { kind: "error", message: "Nie udało się sprawdzić w bazie, czy to zdarzenie już było." };
    if (!existing) continue; // wpis zniknął w międzyczasie (zwolniona rezerwacja) – próbujemy jeszcze raz
    const stale = existing.status === PENDING_STATUS && Date.now() - Date.parse(existing.created_at) > STALE_PENDING_MS;
    if (!stale || attempt === 2) return { kind: "duplicate", briefing: existing };
    await db.from("briefings").delete().eq("id", existing.id).eq("status", PENDING_STATUS);
  }
  return { kind: "error", message: "Nie udało się zarezerwować zdarzenia. Spróbuj ponownie." };
}

/** Uzupełnia zarezerwowany wpis gotową notatką (status „ok”). */
export async function completeWebhookEvent(id: number, content: string): Promise<BriefingOutcome> {
  const db = getSupabase();
  if (!db) return NO_DB;
  const { data, error } = await db
    .from("briefings")
    .update({ content, status: "ok" })
    .eq("id", id)
    .select(COLUMNS)
    .single();
  if (error || !data) {
    console.error("[briefings] zapis notatki", error?.code, error?.message);
    return { ok: false, status: 500, message: "Notatka powstała, ale nie udało się zapisać jej w bazie. Spróbuj ponownie." };
  }
  return { ok: true, briefing: data as Briefing };
}

/** Zwalnia rezerwację, gdy notatka nie powstała – nie zostaje żaden wpis, a zdarzenie można wysłać ponownie. */
export async function releaseWebhookEvent(id: number): Promise<void> {
  const db = getSupabase();
  if (!db) return;
  const { error } = await db.from("briefings").delete().eq("id", id).eq("status", PENDING_STATUS);
  if (error) console.error("[briefings] zwolnienie rezerwacji", error.code, error.message);
}

/**
 * Ostatnie raporty (najnowsze na górze) – dla strony /briefings. Wołać dopiero po sprawdzeniu,
 * że ktoś jest zalogowany: raporty są wspólne, a klucz secret omija RLS.
 */
export async function listBriefings(limit = 20): Promise<Omit<Briefing, "sources" | "event_id">[] | null> {
  const db = getSupabase();
  if (!db) return null;
  const { data, error } = await db
    .from("briefings")
    .select("id, created_at, content, status, trigger_type")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) {
    console.error("[briefings] odczyt", error.code, error.message);
    return null;
  }
  return data as Omit<Briefing, "sources" | "event_id">[];
}
