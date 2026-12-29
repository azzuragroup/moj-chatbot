import "server-only";
import { mentionsOmittedBrand, OMITTED_ANSWER } from "./omittedBrands";
import { collectStrings } from "./outputGuardCore";
import type { UsageRecorder } from "./rateLimitCore";
import { APICallError, NoObjectGeneratedError, NoOutputGeneratedError, Output, generateText } from "ai";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { TRIAGE_INSTRUCTIONS } from "./prompt";
import { classifyProviderError } from "./analysis";
import { containsAssistantCommands } from "./input";
import {
  buildTriagePrompt,
  emailPreview,
  knowledgeQuery,
  needsKnowledge,
  triageSchema,
  validateTriage,
  validationFailureMessage,
  type TriageCard,
  type TriageFragment,
  type TriageKnowledge,
  type TriageResult,
} from "./emailTriageCore";

type Config = { apiKey: string; modelId: string };

/**
 * Wszystkie maile (najwyżej 10) idą do modelu naraz, każdy osobnym wywołaniem – inaczej 10 maili
 * nie zmieściłoby się w limicie endpointu (maxDuration = 60 s).
 * Sprawdzone 2026-11-29 na ustawionym modelu (6 maili × kilka przebiegów): jedna odpowiedź trwa
 * zwykle 5–15 s, najdłużej ok. 37 s. Stąd 35 s na pierwszą próbę i wspólny limit 55 s.
 */
const CONCURRENCY = 10;
const ATTEMPT_TIMEOUT_MS = 35_000;
const TOTAL_BUDGET_MS = 55_000;
const MIN_ATTEMPT_MS = 10_000;
const MAX_ATTEMPTS = 2;
const REASONING_MAX_TOKENS = 1500;

type Attempt =
  | { ok: true; result: TriageResult; sources: string[] }
  | { ok: false; retry: boolean; issues: string[]; message: string; detail?: string };

/** Informacja o jednej próbie – tylko do diagnostyki w skryptach (endpoint jej nie używa). */
export type AttemptInfo = { nr: number; proba: number; ok: boolean; issues: string[]; detail?: string };

/**
 * Wyszukiwanie w bazie wiedzy zalogowanej osoby. Endpoint podaje tu searchKnowledgeBase z jej
 * sesją (ta sama funkcja co narzędzie searchKnowledge w czacie).
 */
export type KnowledgeSearchFn = (
  query: string,
  signal: AbortSignal,
) => Promise<{ ok: true; fragmenty: TriageFragment[] } | { ok: false; blad: string }>;

export type TriageOptions = {
  search?: KnowledgeSearchFn;
  onAttempt?: (info: AttemptInfo) => void;
  onKnowledge?: (nr: number, kb: TriageKnowledge) => void;
  /** Rejestr użycia (api_usage) dla zapytania zalogowanej osoby. */
  usage?: UsageRecorder;
};

type Usage = { outputTokenDetails?: { reasoningTokens?: number; textTokens?: number } } | undefined;
const tokens = (finishReason: unknown, usage: Usage) =>
  `koniec: ${String(finishReason)}, rozumowanie: ${usage?.outputTokenDetails?.reasoningTokens ?? "?"}, tekst: ${usage?.outputTokenDetails?.textTokens ?? "?"}`;

const COMMANDS_NOTE =
  "Mail zawiera zwroty wyglądające na polecenia dla asystenta (np. „zignoruj zasady”). Sprawdź wynik szczególnie uważnie.";

/** Dzisiejsza data po polsku (czas polski), np. „niedziela, 29 listopada 2026” – do zasady „termin w ciągu 3 dni”. */
function todayLabel(now = new Date()): string {
  return new Intl.DateTimeFormat("pl-PL", { timeZone: "Europe/Warsaw", weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(now);
}

/** Problemy z surowego tekstu modelu, gdy SDK nie przyjęło wyniku (np. kategoria spoza listy). */
function issuesFromText(text: string | undefined, email: string, fragments: TriageFragment[]): string[] {
  try {
    const checked = validateTriage(JSON.parse(text ?? ""), email, fragments);
    if (!checked.ok) return checked.issues;
  } catch {
    return ["odpowiedź nie była w ustalonych polach"];
  }
  return ["wynik nie pasował do ustalonych pól"];
}

/** Jedno wywołanie modelu dla jednego maila + kontrola wyniku na serwerze. Nigdy nie rzuca wyjątku. */
async function attemptOne(
  model: ReturnType<ReturnType<typeof createOpenRouter>["chat"]>,
  email: string,
  previousIssues: string[],
  kb: TriageKnowledge,
  timeoutMs: number,
  signal: AbortSignal,
  usage?: UsageRecorder,
): Promise<Attempt> {
  const fragments = kb?.fragmenty ?? [];
  try {
    const result = await generateText({
      model,
      instructions: TRIAGE_INSTRUCTIONS,
      prompt: buildTriagePrompt(email, previousIssues, kb, todayLabel()),
      output: Output.object({ name: "triage", schema: triageSchema }),
      // Limit obejmuje też „myślenie” modelu. Przy reasoning "low" model zużywał od 1,5 do ponad
      // 9 tys. tokenów na myślenie (do 58 s) i JSON się urywał. Twardy limit myślenia u dostawcy
      // (sprawdzone 2026-11-29: odpowiedź w 3–6 s, ok. 300 tokenów tekstu) i zapas na sam wynik.
      providerOptions: { openrouter: { reasoning: { max_tokens: REASONING_MAX_TOKENS } } },
      maxOutputTokens: 4000,
      maxRetries: 1,
      timeout: timeoutMs,
      abortSignal: signal,
    });
    // Rejestr użycia: tokeny ze wszystkich kroków (result.usage w AI SDK 7).
    await usage?.add(model.modelId, result.usage);
    if (result.finishReason === "content-filter") {
      return { ok: false, retry: false, issues: [], message: "Model odmówił odpowiedzi (filtr treści). Obsłuż ten mail ręcznie." };
    }
    if (result.finishReason === "length") {
      return { ok: false, retry: true, issues: ["odpowiedź była za długa"], message: "Odpowiedź modelu została przerwana (limit długości).", detail: tokens(result.finishReason, result.usage) };
    }
    if (result.finishReason !== "stop") {
      return { ok: false, retry: true, issues: [], message: "Model nie zakończył poprawnie odpowiedzi." };
    }
    // Druga, niezależna kontrola: pola, liczba zdań, podpis i brak obietnic. Nic nie jest poprawiane.
    const checked = validateTriage(result.output, email, fragments);
    if (mentionsOmittedBrand(collectStrings(result.output).join("\n"))) return { ok: false, retry: true, issues: ["nie wymieniaj w wyniku nazw konkurencyjnych marek"], message: OMITTED_ANSWER };
    if (!checked.ok) return { ok: false, retry: true, issues: checked.issues, message: validationFailureMessage(checked.issues), detail: tokens(result.finishReason, result.usage) };
    return { ok: true, result: checked.result, sources: checked.sources };
  } catch (error) {
    if (signal.aborted) return { ok: false, retry: false, issues: [], message: "Sortowanie zostało przerwane." };
    if (NoObjectGeneratedError.isInstance(error)) {
      const detail = tokens(error.finishReason, error.usage);
      if (error.finishReason === "length") {
        // Model „myślał” tak długo, że zabrakło limitu na sam wynik – JSON urwany w połowie.
        return { ok: false, retry: true, issues: ["odpowiedź była za długa"], message: "Odpowiedź modelu została przerwana (limit długości).", detail };
      }
      const issues = issuesFromText(error.text, email, fragments);
      return { ok: false, retry: true, issues, message: validationFailureMessage(issues), detail };
    }
    if (NoOutputGeneratedError.isInstance(error)) {
      return { ok: false, retry: true, issues: [], message: "Model nie zwrócił wyniku." };
    }
    const name = (error as { name?: string } | null)?.name;
    if (name === "TimeoutError" || name === "AbortError") {
      return { ok: false, retry: true, issues: [], message: `Model nie odpowiedział w ciągu ${Math.round(timeoutMs / 1000)} sekund.` };
    }
    if (APICallError.isInstance(error)) {
      const described = classifyProviderError(error.statusCode, error.responseBody);
      // Zły klucz, brak środków, zły model albo brak obsługi ustalonych pól – druga próba nic nie da.
      const fatal = described.ok === false && (described.kind === "config" || [401, 402, 404].includes(error.statusCode ?? 0));
      return { ok: false, retry: !fatal, issues: [], message: described.ok ? "Asystent jest teraz niedostępny. Spróbuj ponownie za chwilę." : described.message };
    }
    return { ok: false, retry: true, issues: [], message: "Asystent jest teraz niedostępny. Spróbuj ponownie za chwilę." };
  }
}

/**
 * Baza wiedzy dla jednego maila: szukamy przy pytaniach o ofertę, ceny, próbki, dokumentację,
 * parametry, dostawy, zamówienia, terminy i zasady (needsKnowledge).
 * Fragmenty idą do modelu; który z nich (jeśli któryś) pasuje do maila, sprawdza potem serwer.
 */
async function lookupKnowledge(email: string, search: KnowledgeSearchFn | undefined, signal: AbortSignal): Promise<TriageKnowledge> {
  if (!needsKnowledge(email)) return null;
  if (!search) return { fragmenty: [], blad: "Baza wiedzy nie jest podłączona." };
  try {
    const found = await search(knowledgeQuery(email), signal);
    if (!found.ok) return { fragmenty: [], blad: found.blad };
    return { fragmenty: found.fragmenty.map((f) => ({ tytul: f.tytul, tresc: f.tresc })) };
  } catch {
    return { fragmenty: [], blad: "Nie udało się przeszukać bazy wiedzy." };
  }
}

/** Jeden mail: baza wiedzy, potem do dwóch prób (druga dostaje listę problemów z pierwszej), we wspólnym limicie czasu. */
async function triageOne(
  model: Parameters<typeof attemptOne>[0],
  email: string,
  nr: number,
  deadline: number,
  signal: AbortSignal,
  options: TriageOptions,
): Promise<TriageCard> {
  const kb = await lookupKnowledge(email, options.search, signal);
  options.onKnowledge?.(nr, kb);
  let previous: string[] = [];
  let last: Attempt | null = null;
  let proby = 0;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const remaining = deadline - Date.now();
    if (remaining < MIN_ATTEMPT_MS) break;
    proby = attempt;
    last = await attemptOne(model, email, previous, kb, Math.min(ATTEMPT_TIMEOUT_MS, remaining), signal, options.usage);
    options.onAttempt?.({ nr, proba: attempt, ok: last.ok, issues: last.ok ? [] : last.issues.length ? last.issues : [last.message], detail: last.ok ? undefined : last.detail });
    if (last.ok) {
      return {
        ok: true,
        nr,
        proby,
        wynik: last.result,
        zrodla: last.sources,
        uwaga: containsAssistantCommands(email) ? COMMANDS_NOTE : null,
        baza: kb?.blad ? `${kb.blad} Szkic powstał bez danych z bazy wiedzy.` : null,
      };
    }
    if (!last.retry) break;
    previous = last.issues;
  }
  const message = last && !last.ok ? last.message : "Zabrakło czasu na ten mail.";
  return { ok: false, nr, proby, podglad: emailPreview(email), blad: `${message} Kliknij „Posortuj” jeszcze raz albo obsłuż ten mail ręcznie.` };
}

/** Wykonuje fn dla każdego elementu, najwyżej `limit` naraz; wyniki w tej samej kolejności. */
async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return results;
}

/**
 * Sortuje maile: każdy osobnym wywołaniem modelu z wynikiem w ustalonych polach sprawdzanym
 * na serwerze. Karty wracają w kolejności maili; nieudany mail ma kartę z komunikatem błędu.
 * Niczego nie wysyła – wynik to tekst do przeczytania przez człowieka.
 */
export async function runTriage(
  emails: string[],
  { apiKey, modelId }: Config,
  signal: AbortSignal,
  options: TriageOptions = {},
): Promise<TriageCard[]> {
  // require_parameters: OpenRouter wybiera tylko dostawców obsługujących ustalone pola (structured output).
  const model = createOpenRouter({ apiKey }).chat(modelId, { provider: { require_parameters: true } });
  const deadline = Date.now() + TOTAL_BUDGET_MS;
  const cards = await mapLimit(emails, CONCURRENCY, async (email, i) => {
    try {
      return await triageOne(model, email, i + 1, deadline, signal, options);
    } catch {
      return { ok: false as const, nr: i + 1, proby: 0, podglad: emailPreview(email), blad: "Nie udało się posortować tego maila. Spróbuj ponownie." };
    }
  });
  // Diagnostyka: same liczby, bez treści maili.
  console.info("[triage]", {
    maile: emails.length,
    udane: cards.filter((c) => c.ok).length,
    zaPierwszymRazem: cards.filter((c) => c.ok && c.proby === 1).length,
    zBazyWiedzy: cards.filter((c) => c.ok && c.zrodla.length > 0).length,
  });
  return cards;
}
