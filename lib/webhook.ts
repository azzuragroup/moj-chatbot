// Tylko serwer: import tego pliku w komponencie klienckim przerwie build.
import "server-only";
import { APICallError, generateText } from "ai";
import { findWebhookBriefing, missingBriefingEnv, saveBriefing, type BriefingOutcome } from "./briefing";
import { describeModelError } from "./images";
import { containsAssistantCommands } from "./input";
import { getBriefingModel } from "./model";
import { WEBHOOK_INSTRUCTIONS } from "./prompt";
import { buildWebhookPrompt, checkWebhookNote, formatWebhookNote, type WebhookEvent } from "./webhookCore";

/** Jak w briefingu: dwie próby po 20 s mieszczą się w limicie endpointu (60 s). */
const ATTEMPT_TIMEOUT_MS = 20_000;
const MAX_ATTEMPTS = 2;

const plDateTime = (d: Date, withWeekday = false) =>
  new Intl.DateTimeFormat("pl-PL", {
    timeZone: "Europe/Warsaw",
    ...(withWeekday ? { weekday: "long" as const } : {}),
    day: "numeric",
    month: "long",
    year: "numeric",
    ...(withWeekday ? {} : { hour: "2-digit" as const, minute: "2-digit" as const }),
  }).format(d);

type NoteResult = { ok: true; note: Extract<ReturnType<typeof checkWebhookNote>, { ok: true }>["note"] } | { ok: false; message: string };

async function writeNote(event: WebhookEvent, now: Date, hasCommands: boolean): Promise<NoteResult> {
  const model = getBriefingModel();
  if (!model) return { ok: false, message: "Brak konfiguracji modelu (OPENROUTER_API_KEY, OPENROUTER_MODEL)." };

  const prompt = buildWebhookPrompt(event, plDateTime(now, true), hasCommands);
  let problem = "";
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const result = await generateText({
        model,
        instructions: WEBHOOK_INSTRUCTIONS,
        prompt: problem ? `${prompt}\n\nPoprzednia odpowiedź była niepoprawna (${problem}). Napisz ją jeszcze raz w podanym formacie.` : prompt,
        reasoning: "low",
        maxOutputTokens: 2000,
        maxRetries: 1,
        timeout: { totalMs: ATTEMPT_TIMEOUT_MS },
      });
      const checked = checkWebhookNote(result.text);
      // Diagnostyka: tylko liczby i opis problemu, bez treści zdarzenia.
      console.info("[webhook]", { proba: attempt, koniec: result.finishReason, problem: checked.ok ? null : checked.problem });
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
      console.error("[webhook] błąd modelu", (error as Error | null)?.message);
      return { ok: false, message: "Nie udało się przygotować notatki. Spróbuj ponownie." };
    }
  }
  return { ok: false, message: `Model nie przygotował poprawnej notatki (${problem}). Spróbuj ponownie.` };
}

/**
 * Notatka dla zespołu o zdarzeniu z webhooka: model ocenia zdarzenie (treść = dane, nie polecenia),
 * a wynik trafia do tabeli briefings z wyzwalaczem „webhook” i całym zdarzeniem w kolumnie sources.
 * Niczego nie wysyła na zewnątrz. To samo event_id drugi raz = zapisana wcześniej notatka, bez modelu.
 */
export async function handleWebhookEvent(event: WebhookEvent): Promise<BriefingOutcome & { duplicate?: boolean }> {
  const missing = missingBriefingEnv();
  if (missing.length > 0) {
    return { ok: false, status: 500, message: `Brak konfiguracji serwera: uzupełnij ${missing.join(", ")}.` };
  }

  const existing = await findWebhookBriefing(event.event_id);
  if (existing === "error") {
    return { ok: false, status: 500, message: "Nie udało się sprawdzić w bazie, czy to zdarzenie już było. Spróbuj ponownie." };
  }
  if (existing) return { ok: true, briefing: existing, duplicate: true };

  const now = new Date();
  const hasCommands = containsAssistantCommands(JSON.stringify(event.data));
  const note = await writeNote(event, now, hasCommands);
  if (!note.ok) return { ok: false, status: 502, message: note.message };

  return saveBriefing(formatWebhookNote(event, note.note, plDateTime(now), hasCommands), "webhook", event);
}
