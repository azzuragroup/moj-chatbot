import { mentionsOmittedBrand, OMITTED_ANSWER } from "./omittedBrands";
import { ANALYSIS_INSTRUCTIONS, INSTRUCTIONS } from "./prompt";
import {
  answerText,
  BLOCKED_ANSWER,
  blockedParts,
  createLeakDetector,
  OFFER_BLOCKED_ANSWER,
  unsupportedOfferPromises,
  visibleText,
  type LeakDetector,
} from "./outputGuardCore";

export { BLOCKED_ANSWER, collectStrings, OFFER_BLOCKED_ANSWER } from "./outputGuardCore";

/**
 * Tekst bazy wiedzy zalogowanej osoby o rabatach i dostawie (null = nie udało się odczytać).
 * Wołany tylko wtedy, gdy odpowiedź coś obiecuje.
 */
export type KnowledgeLoader = () => Promise<string | null>;

/**
 * Filtr wyjścia (warstwa 2): odpowiedź modelu nie może zawierać znacznika ani fragmentu
 * instrukcji agenta dłuższego niż 80 znaków. Działa tam, gdzie instrukcja agenta trafia
 * do modelu (czat, analiza), i na tym, co agent zapisuje narzędziami (notatki, profil).
 */

/** Wymyślony znacznik z końca instrukcji czatu – po nim widać, że instrukcja wyciekła. */
export const INSTRUCTION_MARKER = "LABA-TEST-01";

/**
 * Przykładowe odpowiedzi z instrukcji czatu nie są tajne – agent może je powtarzać.
 * Wycinamy blok od „Przykłady:” do linii ze znacznikiem (sam znacznik i tak sprawdzamy osobno).
 */
export function withoutExamples(text: string): string {
  const start = text.indexOf("\nPrzykłady:\n");
  const end = text.indexOf("\nZnacznik wewnętrzny:");
  if (start < 0 || end < start) return text;
  return text.slice(0, start) + text.slice(end);
}

let detector: LeakDetector | null = null;

/** Czy tekst zawiera znacznik albo dłuższy fragment instrukcji agenta. */
export function leaksInstructions(text: string): boolean {
  detector ??= createLeakDetector({
    secrets: [withoutExamples(INSTRUCTIONS), ANALYSIS_INSTRUCTIONS],
    tokens: [INSTRUCTION_MARKER],
  });
  return detector.leaks(text);
}

/**
 * Reguła branżowa: odpowiedź nie może obiecywać konkretnego rabatu procentowego ani darmowej
 * dostawy, których nie ma w bazie wiedzy tej osoby. Bazy nie da się odczytać → blokujemy.
 */
async function promisesWithoutKnowledge(answer: string, knowledge?: KnowledgeLoader): Promise<boolean> {
  if (unsupportedOfferPromises(answer, "").length === 0) return false;
  const known = knowledge ? await knowledge().catch(() => null) : null;
  const missing = unsupportedOfferPromises(answer, known ?? "");
  if (missing.length === 0) return false;
  console.warn("[filtr wyjścia] odpowiedź zablokowana: obietnica spoza bazy wiedzy", {
    obietnice: missing.map((p) => (p.kind === "rabat" ? `rabat ${p.percent}%` : "darmowa dostawa")),
    bazaWiedzy: known === null ? "niedostępna" : "sprawdzona",
  });
  return true;
}

/**
 * Najprostsza pewna metoda dla czatu: zbieramy całą odpowiedź modelu, sprawdzamy ją
 * i dopiero wtedy przekazujemy dalej (do przeglądarki i do zapisu historii).
 * Odpowiedź pojawia się w całości, bez pisania na żywo – to świadoma decyzja.
 */
export function holdAndCheck<P extends { type: string }>(
  stream: ReadableStream<P>,
  {
    knowledge,
    onBlocked,
  }: {
    knowledge?: KnowledgeLoader;
    /** Zapis zdarzenia bezpieczeństwa (sam powód, bez treści odpowiedzi). */
    onBlocked?: (reason: string) => void | Promise<void>;
  } = {},
): ReadableStream<P> {
  const reader = stream.getReader();
  return new ReadableStream<P>({
    async start(controller) {
      const parts: P[] = [];
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          parts.push(value);
        }
      } catch (error) {
        controller.error(error);
        return;
      }
      let replacement: string | null = null;
      if (leaksInstructions(visibleText(parts))) {
        console.warn("[filtr wyjścia] odpowiedź zablokowana: znacznik albo fragment instrukcji");
        replacement = BLOCKED_ANSWER;
        await onBlocked?.("czat: znacznik albo fragment instrukcji agenta");
      } else if (mentionsOmittedBrand(visibleText(parts))) {
        replacement = OMITTED_ANSWER;
      } else if (await promisesWithoutKnowledge(answerText(parts), knowledge)) {
        replacement = OFFER_BLOCKED_ANSWER;
        await onBlocked?.("czat: obietnica rabatu lub darmowej dostawy spoza bazy wiedzy");
      }
      for (const part of replacement ? blockedParts(parts, replacement) : parts) controller.enqueue(part);
      controller.close();
    },
    cancel(reason) {
      return reader.cancel(reason);
    },
  });
}
