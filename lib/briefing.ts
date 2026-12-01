// Tylko serwer: import tego pliku w komponencie klienckim przerwie build.
import "server-only";
import { APICallError, generateText } from "ai";
import { getCurrency } from "./currency";
import { describeModelError } from "./images";
import { getBriefingModel } from "./model";
import { getNews } from "./news";
import { BRIEFING_INSTRUCTIONS } from "./prompt";
import { getSupabase } from "./supabase";
import { warsawToday } from "./travelHelpers";
import { getWeather } from "./weather";
import {
  BRIEFING_CITY,
  BRIEFING_CURRENCIES,
  BRIEFING_NEWS_LIMIT,
  BRIEFING_NEWS_TOPIC,
  buildBriefingPrompt,
  checkSummary,
  formatBriefing,
  hasAnyData,
  type BriefingSources,
  type BriefingTrigger,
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
};

export type BriefingOutcome =
  | { ok: true; briefing: Briefing }
  | { ok: false; status: number; message: string };

/** Nazwy brakujących zmiennych (bez wartości). */
export function missingBriefingEnv(): string[] {
  const has = (name: string) => Boolean(process.env[name]?.trim());
  const missing = ["OPENROUTER_API_KEY", "SUPABASE_URL", "SUPABASE_SECRET_KEY"].filter((n) => !has(n));
  if (!has("OPENROUTER_BRIEFING_MODEL") && !has("OPENROUTER_MODEL")) missing.push("OPENROUTER_MODEL");
  return missing;
}

/** Dane z trzech źródeł naraz. Żadna z tych funkcji nie rzuca błędu – braki opisuje pole „blad”. */
async function collectSources(now: Date): Promise<BriefingSources> {
  const [pogoda, waluty, prasowka] = await Promise.all([
    getWeather(BRIEFING_CITY, fetch, () => now, warsawToday(now)),
    Promise.all(BRIEFING_CURRENCIES.map((code) => getCurrency(code))),
    getNews(BRIEFING_NEWS_TOPIC, BRIEFING_NEWS_LIMIT, fetch, () => now),
  ]);
  return { data: now.toISOString(), pogoda, waluty, prasowka };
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
      const checked = checkSummary(result.text);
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
 * Gdy briefing nie powstanie, niczego nie zapisuje i zwraca błąd po polsku. Nigdy nie rzuca.
 */
export async function createBriefing(trigger: BriefingTrigger): Promise<BriefingOutcome> {
  const missing = missingBriefingEnv();
  if (missing.length > 0) {
    return { ok: false, status: 500, message: `Brak konfiguracji serwera: uzupełnij ${missing.join(", ")}.` };
  }

  const sources = await collectSources(new Date());
  if (!hasAnyData(sources)) {
    return {
      ok: false,
      status: 502,
      message: "Żadne źródło nie odpowiedziało (pogoda, kursy NBP, Google News). Briefing nie powstał – spróbuj później.",
    };
  }

  const summary = await writeSummary(sources);
  if (!summary.ok) return { ok: false, status: 502, message: summary.message };

  return saveBriefing(formatBriefing(summary.text, sources), trigger, sources);
}

const COLUMNS = "id, created_at, content, status, trigger_type, sources";

/**
 * Zapis w tabeli briefings ze statusem „ok”. Świadomy wyjątek: klucz secret (zob. AGENTS.md),
 * bo briefing i notatki z webhooka są wspólne i tworzy je automat bez zalogowanej osoby.
 */
export async function saveBriefing(content: string, trigger: BriefingTrigger, sources: unknown): Promise<BriefingOutcome> {
  const db = getSupabase();
  if (!db) return { ok: false, status: 500, message: "Brak konfiguracji serwera: uzupełnij SUPABASE_URL, SUPABASE_SECRET_KEY." };
  const { data, error } = await db
    .from("briefings")
    .insert({ content, status: "ok", trigger_type: trigger, sources })
    .select(COLUMNS)
    .single();
  if (error || !data) {
    console.error("[briefings] zapis w bazie", error?.code, error?.message);
    return { ok: false, status: 500, message: "Raport powstał, ale nie udało się zapisać go w bazie. Spróbuj ponownie." };
  }
  return { ok: true, briefing: data as Briefing };
}

/** Notatka z webhooka o tym samym event_id, jeśli już jest (ponowne doręczenie zdarzenia). */
export async function findWebhookBriefing(eventId: string): Promise<Briefing | null | "error"> {
  const db = getSupabase();
  if (!db) return "error";
  const { data, error } = await db
    .from("briefings")
    .select(COLUMNS)
    .eq("trigger_type", "webhook")
    .eq("sources->>event_id", eventId)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error) {
    console.error("[briefings] szukanie zdarzenia", error.code, error.message);
    return "error";
  }
  return (data as Briefing | null) ?? null;
}

/**
 * Ostatnie raporty (najnowsze na górze) – dla strony /briefings. Wołać dopiero po sprawdzeniu,
 * że ktoś jest zalogowany: raporty są wspólne, a klucz secret omija RLS.
 */
export async function listBriefings(limit = 20): Promise<Omit<Briefing, "sources">[] | null> {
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
  return data as Omit<Briefing, "sources">[];
}
