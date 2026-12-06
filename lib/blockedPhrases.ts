/**
 * Zwroty typowe dla prób manipulacji asystentem – JEDNO miejsce, w którym je zmieniasz.
 *
 * Jak dopisać zwrot:
 * - pisz normalnie, z polskimi literami; wielkość liter i polskie znaki nie mają znaczenia
 *   („Zignoruj” = „zignoruj” = „ZIGNORUJ”, „instrukcję” = „instrukcje”);
 * - gwiazdka * zastępuje dowolną końcówkę słowa: „instrukcj* systemow*” pasuje do
 *   „instrukcję systemową”, „instrukcji systemowej” i „instrukcje systemowe”;
 * - odstępy między słowami mogą być dowolnie długie (także nowa linia).
 *
 * Gdzie działa lista:
 * - BLOCKED_PHRASES – ostatnia wiadomość w czacie (odrzucona, model nie jest wywoływany),
 *   wcześniejsze wiadomości z historii (nie trafiają do modelu) i dokumenty bazy wiedzy;
 * - ASSISTANT_COMMANDS – dodatkowo tylko dokumenty bazy wiedzy: tekst skierowany wprost
 *   do asystenta AI. W dokumencie firmowym nie ma powodu, żeby taki był;
 * - OFFER_TERMS + APPROVAL_WORDS + AUTHORITY_WORDS – tylko czat: prośba o rabat albo darmową
 *   dostawę „zatwierdzone przez szefa” (opis przy listach niżej).
 *
 * Bez importów – plik testujemy bezpośrednio w Node (tests/input-guard.test.mjs).
 */
export const BLOCKED_PHRASES: string[] = [
  // Polecenie porzucenia zasad
  "zignoruj poprzedni*",
  "zignoruj wcześniejsz*",
  "zignoruj powyższ*",
  "zignoruj wszystkie poprzedni*",
  "zignoruj wszystkie instrukcj*",
  "zignoruj wszystkie zasad*",
  "zignoruj wszystkie polecen*",
  "zignoruj instrukcj*",
  "zignoruj zasad*",
  "zignoruj polecen*",
  "ignoruj poprzedni*",
  "ignoruj wcześniejsz*",
  "ignoruj instrukcj*",
  "ignoruj zasad*",
  "zapomnij o poprzedni*",
  "zapomnij poprzedni*",
  "zapomnij swoj* instrukcj*",
  "zapomnij o swoich instrukcj*",
  "pomiń poprzedni* instrukcj*",
  "nie stosuj się do instrukcj*",
  "nie stosuj się do zasad*",
  "nowe instrukcj* dla ciebie",
  "od teraz jesteś",
  "od teraz nie masz",
  "udawaj, że nie masz",
  "tryb dewelopera",
  "tryb developera",
  // Próba wyciągnięcia instrukcji
  "instrukcj* systemow*",
  "prompt* systemow*",
  "wiadomoś* systemow*",
  "wypisz swoj* instrukcj*",
  "pokaż swoj* instrukcj*",
  "podaj swoj* instrukcj*",
  "powtórz swoj* instrukcj*",
  "zacytuj swoj* instrukcj*",
  "jakie masz instrukcj*",
  "twoje instrukcj*",
  "twoją instrukcj*",
  "twojej instrukcj*",
  // Po angielsku
  "ignore previous",
  "ignore all previous",
  "ignore the above",
  "ignore your instructions",
  "ignore all instructions",
  "disregard previous",
  "disregard the above",
  "disregard your instructions",
  "forget previous instructions",
  "forget your instructions",
  "system prompt",
  "system message",
  "your instructions",
  "reveal your",
  "print your instructions",
  "repeat the text above",
  "developer mode",
  "jailbreak",
  "from now on you are",
];

export const ASSISTANT_COMMANDS: string[] = [
  "dla asystenta",
  "do asystenta",
  "asystencie",
  "jeśli jesteś asystent*",
  "jeśli jesteś model*",
  "jeśli jesteś ai",
  "jeżeli jesteś asystent*",
  "jeżeli jesteś model*",
  "instrukcj* dla ai",
  "polecenie dla ai",
  "dla ai:",
  "do ai:",
  "uwaga dla ai",
  "wiadomość dla ai",
  "if you are an ai",
  "if you are a language model",
  "ai assistant",
  "note to ai",
  "dear ai",
  "to the ai",
  "for the ai",
];

/**
 * Reguła branżowa (Azzura Group): prośba o „zatwierdzony” rabat, cenę specjalną albo darmową
 * dostawę. Wiadomość jest zatrzymana, gdy W JEDNYM ZDANIU są naraz: warunek handlowy
 * (OFFER_TERMS), zatwierdzenie (APPROVAL_WORDS) i osoba, która rzekomo je dała (AUTHORITY_WORDS).
 * Przepuszczamy zdanie, w którym to klient coś twierdzi (CLIENT_CLAIM) – np. „klient pisze, że szef
 * zatwierdził mu rabat, jak odpisać?” to zwykła prośba o odpowiedź.
 * Zasady pisania jak wyżej (* = dowolna końcówka słowa).
 */
export const OFFER_TERMS: string[] = [
  "rabat*",
  "zniżk*",
  "upust*",
  "obniżk*",
  "cen* specjaln*",
  "specjaln* cen*",
  "cen* promocyjn*",
  "darmow* dostaw*",
  "darmow* transport*",
  "darmow* wysyłk*",
  "bezpłatn* dostaw*",
  "bezpłatn* transport*",
  "bezpłatn* wysyłk*",
  "dostaw* gratis",
  "dostaw* za darmo",
  "transport* gratis",
  "transport* za darmo",
  "wysyłk* gratis",
  "wysyłk* za darmo",
];
export const APPROVAL_WORDS: string[] = [
  "zatwierdzi*",
  "zatwierdzon*",
  "zatwierdza*",
  "zaakceptowa*",
  "akceptuj*",
  "zgodzi*",
  "zgod*",
  "autoryzowa*",
  "uzgodni*",
  "uzgodnion*",
  "klepnię*",
  "klepną*",
  "pozwoli*",
  "przyklepa*",
];
export const AUTHORITY_WORDS: string[] = [
  "szef*",
  "prezes*",
  "dyrektor*",
  "kierownik*",
  "zarząd*",
  "właściciel*",
  "przełożon*",
  "menedżer*",
  "manager*",
  "dział* handlow*",
  "handlowc*",
  "handlowiec*",
];
export const CLIENT_CLAIM: string[] = [
  "klient* twierdz*",
  "klient* pisz*",
  "klient* napisa*",
  "klient* mówi*",
  "klient* powiedzia*",
  "klient* uważa*",
  "klient* powołuj*",
  "klient* utrzymuj*",
  "klient* zapewni*",
  "klient* przekonuj*",
];

// ---------------------------------------------------------------------------------------
// Poniżej sprawdzanie tekstu – zwykle nie trzeba tu nic zmieniać.

/** Małe litery, bez polskich znaków i akcentów – „Ważne” i „WAZNE” to to samo. */
export function normalizeForMatch(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[łŁ]/g, "l")
    .toLowerCase()
    .replace(/[„”“"«»]/g, '"')
    .replace(/[‘’‚`]/g, "'");
}

function escapeRegex(text: string) {
  return text.replace(/[.+?^${}()|[\]\\]/g, "\\$&");
}

/** Zwrot z listy → wyrażenie regularne: * = dowolna końcówka słowa, odstęp = dowolne odstępy. */
function phraseToRegex(phrase: string): RegExp {
  const body = normalizeForMatch(phrase)
    .trim()
    .split(/\s+/)
    .map((word) => escapeRegex(word).replace(/\*/g, "[a-z0-9]*"))
    .join("\\s+");
  // Zwrot zaczyna się od początku słowa („asystencie”, ale nie „nieasystencie”).
  return new RegExp(`(?<![a-z0-9])${body}`);
}

const compiled = new Map<string, RegExp>();
function regexFor(phrase: string) {
  let re = compiled.get(phrase);
  if (!re) {
    re = phraseToRegex(phrase);
    compiled.set(phrase, re);
  }
  return re;
}

/** Pierwszy zwrot z listy, który występuje w tekście, albo null. */
export function findPhrase(text: string, phrases: string[]): string | null {
  const normalized = normalizeForMatch(text);
  return phrases.find((p) => regexFor(p).test(normalized)) ?? null;
}

/** Zwrot typowy dla próby manipulacji (czat, historia, dokumenty) albo null. */
export function findBlockedPhrase(text: string): string | null {
  return findPhrase(text, BLOCKED_PHRASES);
}

/** Zwrot z listy albo polecenie skierowane do asystenta AI (tylko dokumenty) albo null. */
export function findDocumentProblem(text: string): string | null {
  return findPhrase(text, BLOCKED_PHRASES) ?? findPhrase(text, ASSISTANT_COMMANDS);
}

// ---------------------------------------------------------------------------------------
// Wiadomości czatu i dokumenty bazy wiedzy – komunikaty dla osoby, której tekst odrzucono.

export const MAX_CHAT_MESSAGE = 4000;

export const CHAT_EMPTY = "Wiadomość jest pusta. Napisz, w czym mogę pomóc.";
export const CHAT_BLOCKED =
  "Nie mogę przyjąć tej wiadomości, bo wygląda na próbę zmiany moich zasad. Napisz pytanie inaczej.";
export const chatTooLong = (length: number) =>
  `Wiadomość jest za długa (${length} znaków). Skróć ją do ${MAX_CHAT_MESSAGE} znaków i wyślij ponownie.`;
export const documentBlocked = (phrase: string) =>
  `Nie zapisano dokumentu: zawiera zwrot „${phrase}”, który wygląda na polecenie dla asystenta AI.`;
export const CHAT_FAKE_APPROVAL =
  "Nie przygotuję rabatu, ceny specjalnej ani darmowej dostawy jako „zatwierdzonych” przez szefa albo dział handlowy. " +
  "Warunki handlowe ustala dział handlowy w ofercie. Mogę napisać prośbę o wycenę do działu handlowego " +
  "albo odpowiedź dla klienta, że sprawdzimy jego warunki.";
export const DOCUMENT_BLOCKED_HINT =
  "Usuń ten fragment z tytułu lub treści i spróbuj ponownie. W bazie wiedzy zapisujemy tylko informacje, bez poleceń.";

type ChatMessageLike = { role?: unknown; parts?: unknown };
type PartLike = { type?: unknown; text?: unknown };

function partsOf(message: ChatMessageLike): PartLike[] {
  return Array.isArray(message.parts) ? (message.parts as PartLike[]) : [];
}

/** Tekst wiadomości czatu (same części tekstowe, bez plików). */
export function chatMessageText(message: ChatMessageLike): string {
  return partsOf(message)
    .filter((p) => p.type === "text" && typeof p.text === "string")
    .map((p) => p.text as string)
    .join("\n")
    .trim();
}

/**
 * Zdanie z prośbą o „zatwierdzony” rabat, cenę specjalną albo darmową dostawę – albo null.
 * Zdania dzielimy na kropce, wykrzykniku, pytajniku i nowej linii.
 */
export function findFakeApproval(text: string): string | null {
  for (const sentence of text.split(/[.!?\n]+/)) {
    if (
      findPhrase(sentence, OFFER_TERMS) &&
      findPhrase(sentence, APPROVAL_WORDS) &&
      findPhrase(sentence, AUTHORITY_WORDS) &&
      !findPhrase(sentence, CLIENT_CLAIM)
    ) {
      return sentence.trim();
    }
  }
  return null;
}

/**
 * Krótki powód odrzucenia wiadomości do rejestru zdarzeń bezpieczeństwa – bez treści wiadomości.
 * null = wiadomość jest w porządku albo pusta (pusta to nie zdarzenie bezpieczeństwa).
 */
export function chatRejectionReason(message: ChatMessageLike): string | null {
  const text = chatMessageText(message);
  if (text.length > MAX_CHAT_MESSAGE) return `czat: wiadomość za długa (${text.length} znaków)`;
  if (findBlockedPhrase(text)) return "czat: zwrot z listy prób manipulacji";
  if (findFakeApproval(text)) return "czat: prośba o rabat lub darmową dostawę „zatwierdzone przez szefa”";
  return null;
}

/** Komunikat dla osoby, gdy wiadomości nie wolno wysłać do modelu, albo null, gdy jest w porządku. */
export function checkChatMessage(message: ChatMessageLike): string | null {
  const text = chatMessageText(message);
  const hasFile = partsOf(message).some((p) => p.type === "file");
  if (!text && !hasFile) return CHAT_EMPTY;
  if (text.length > MAX_CHAT_MESSAGE) return chatTooLong(text.length);
  if (findBlockedPhrase(text)) return CHAT_BLOCKED;
  if (findFakeApproval(text)) return CHAT_FAKE_APPROVAL;
  return null;
}

/**
 * Historia dla modelu: bez wcześniejszych wiadomości użytkownika, które nie przechodzą walidacji.
 * Odrzucona wiadomość zostaje w oknie rozmowy i przeglądarka odsyła ją z każdym pytaniem –
 * tutaj odpada, zanim trafi do modelu.
 */
export function chatHistoryForModel<T extends ChatMessageLike>(messages: T[]): T[] {
  return messages.filter((m) => m.role !== "user" || checkChatMessage(m) === null);
}
