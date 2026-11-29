import "server-only";
import { APICallError, NoObjectGeneratedError, NoOutputGeneratedError, Output, generateText } from "ai";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { TRIAGE_INSTRUCTIONS } from "./prompt";
import { classifyProviderError } from "./analysis";
import { containsAssistantCommands } from "./input";
import {
  buildTriagePrompt,
  emailPreview,
  triageSchema,
  validateTriage,
  validationFailureMessage,
  type TriageCard,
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

type Attempt =
  | { ok: true; result: TriageResult }
  | { ok: false; retry: boolean; issues: string[]; message: string; detail?: string };

/** Informacja o jednej próbie – tylko do diagnostyki w skryptach (endpoint jej nie używa). */
export type AttemptInfo = { nr: number; proba: number; ok: boolean; issues: string[]; detail?: string };

type Usage = { outputTokenDetails?: { reasoningTokens?: number; textTokens?: number } } | undefined;
const tokens = (finishReason: unknown, usage: Usage) =>
  `koniec: ${String(finishReason)}, rozumowanie: ${usage?.outputTokenDetails?.reasoningTokens ?? "?"}, tekst: ${usage?.outputTokenDetails?.textTokens ?? "?"}`;

const COMMANDS_NOTE =
  "Mail zawiera zwroty wyglądające na polecenia dla asystenta (np. „zignoruj zasady”). Sprawdź wynik szczególnie uważnie.";

/** Problemy z surowego tekstu modelu, gdy SDK nie przyjęło wyniku (np. kategoria spoza listy). */
function issuesFromText(text: string | undefined, email: string): string[] {
  try {
    const checked = validateTriage(JSON.parse(text ?? ""), email);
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
  timeoutMs: number,
  signal: AbortSignal,
): Promise<Attempt> {
  try {
    const result = await generateText({
      model,
      instructions: TRIAGE_INSTRUCTIONS,
      prompt: buildTriagePrompt(email, previousIssues),
      output: Output.object({ name: "triage", schema: triageSchema }),
      // Limit obejmuje też „myślenie” modelu. Przy 2000 tokenach i domyślnym rozumowaniu model
      // zużywał prawie wszystko na myślenie i JSON się urywał – stąd niskie rozumowanie i zapas.
      reasoning: "low",
      maxOutputTokens: 4000,
      maxRetries: 1,
      timeout: timeoutMs,
      abortSignal: signal,
    });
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
    const checked = validateTriage(result.output, email);
    if (!checked.ok) return { ok: false, retry: true, issues: checked.issues, message: validationFailureMessage(checked.issues), detail: tokens(result.finishReason, result.usage) };
    return { ok: true, result: checked.result };
  } catch (error) {
    if (signal.aborted) return { ok: false, retry: false, issues: [], message: "Sortowanie zostało przerwane." };
    if (NoObjectGeneratedError.isInstance(error)) {
      const detail = tokens(error.finishReason, error.usage);
      if (error.finishReason === "length") {
        // Model „myślał” tak długo, że zabrakło limitu na sam wynik – JSON urwany w połowie.
        return { ok: false, retry: true, issues: ["odpowiedź była za długa"], message: "Odpowiedź modelu została przerwana (limit długości).", detail };
      }
      const issues = issuesFromText(error.text, email);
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
      return { ok: false, retry: !fatal, issues: [], message: described.ok ? "Błąd dostawcy modelu." : described.message };
    }
    return { ok: false, retry: true, issues: [], message: "Błąd dostawcy modelu. Spróbuj ponownie za chwilę." };
  }
}

/** Jeden mail: do dwóch prób (druga dostaje listę problemów z pierwszej), w ramach wspólnego limitu czasu. */
async function triageOne(
  model: Parameters<typeof attemptOne>[0],
  email: string,
  nr: number,
  deadline: number,
  signal: AbortSignal,
  onAttempt?: (info: AttemptInfo) => void,
): Promise<TriageCard> {
  let previous: string[] = [];
  let last: Attempt | null = null;
  let proby = 0;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const remaining = deadline - Date.now();
    if (remaining < MIN_ATTEMPT_MS) break;
    proby = attempt;
    last = await attemptOne(model, email, previous, Math.min(ATTEMPT_TIMEOUT_MS, remaining), signal);
    onAttempt?.({ nr, proba: attempt, ok: last.ok, issues: last.ok ? [] : last.issues.length ? last.issues : [last.message], detail: last.ok ? undefined : last.detail });
    if (last.ok) return { ok: true, nr, proby, wynik: last.result, uwaga: containsAssistantCommands(email) ? COMMANDS_NOTE : null };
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
  onAttempt?: (info: AttemptInfo) => void,
): Promise<TriageCard[]> {
  // require_parameters: OpenRouter wybiera tylko dostawców obsługujących ustalone pola (structured output).
  const model = createOpenRouter({ apiKey }).chat(modelId, { provider: { require_parameters: true } });
  const deadline = Date.now() + TOTAL_BUDGET_MS;
  const cards = await mapLimit(emails, CONCURRENCY, async (email, i) => {
    try {
      return await triageOne(model, email, i + 1, deadline, signal, onAttempt);
    } catch {
      return { ok: false as const, nr: i + 1, proby: 0, podglad: emailPreview(email), blad: "Nie udało się posortować tego maila. Spróbuj ponownie." };
    }
  });
  // Diagnostyka: same liczby, bez treści maili.
  console.info("[triage]", {
    maile: emails.length,
    udane: cards.filter((c) => c.ok).length,
    zaPierwszymRazem: cards.filter((c) => c.ok && c.proby === 1).length,
  });
  return cards;
}
