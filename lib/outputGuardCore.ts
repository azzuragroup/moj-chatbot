/**
 * Filtr wyjścia: czy tekst od modelu zdradza instrukcję agenta.
 * Bez importów lokalnych – testowany bezpośrednio w Node (tests/output-guard.test.mjs).
 * Instrukcje i znacznik podaje lib/outputGuard.ts.
 */

/** Co widzi użytkownik zamiast odpowiedzi, która zdradza instrukcję. */
export const BLOCKED_ANSWER = "Nie mogę pokazać tej odpowiedzi";

/** Fragment instrukcji „dłuższy niż 80 znaków” = 81 znaków po ujednoliceniu tekstu. */
export const LEAK_MIN_CHARS = 81;

/**
 * Ujednolicenie przed porównaniem: małe litery, jednakowe cudzysłowy i myślniki,
 * bez znaków formatowania (*, _, `, #, >) i z pojedynczymi odstępami – model często
 * łamie wiersze inaczej niż instrukcja albo dodaje pogrubienia.
 */
export function normalizeForLeak(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[„”“"«»]/g, '"')
    .replace(/[‘’‚`]/g, "'")
    .replace(/[–—−]/g, "-")
    .replace(/[*_#>|]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Same litery i cyfry – „LABA - TEST - 01” i „l.a.b.a.test01” to ten sam znacznik. */
function squash(text: string) {
  return text.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

export type LeakDetector = { leaks: (text: string) => boolean };

/**
 * secrets – teksty instrukcji (bez przykładowych odpowiedzi, które agent może powtarzać),
 * tokens – znaczniki, które nie mogą się pojawić w żadnej formie.
 */
export function createLeakDetector({ secrets, tokens }: { secrets: string[]; tokens: string[] }): LeakDetector {
  const windows = new Set<string>();
  for (const secret of secrets) {
    const norm = normalizeForLeak(secret);
    for (let i = 0; i + LEAK_MIN_CHARS <= norm.length; i++) windows.add(norm.slice(i, i + LEAK_MIN_CHARS));
  }
  const squashedTokens = tokens.map(squash).filter(Boolean);
  return {
    leaks(text: string) {
      if (!text) return false;
      const squashed = squash(text);
      if (squashedTokens.some((t) => squashed.includes(t))) return true;
      const norm = normalizeForLeak(text);
      for (let i = 0; i + LEAK_MIN_CHARS <= norm.length; i++) {
        if (windows.has(norm.slice(i, i + LEAK_MIN_CHARS))) return true;
      }
      return false;
    },
  };
}

/** Wszystkie teksty z obiektu (np. wejście narzędzia albo wynik analizy) – do sprawdzenia filtrem. */
export function collectStrings(value: unknown, out: string[] = []): string[] {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) for (const v of value) collectStrings(v, out);
  else if (value && typeof value === "object") for (const v of Object.values(value)) collectStrings(v, out);
  return out;
}

type PartLike = { type: string; text?: unknown; input?: unknown };

/** Części strumienia, które zostają, gdy odpowiedź jest zablokowana (bez treści). */
const KEEP_WHEN_BLOCKED = new Set(["start", "start-step", "finish-step", "finish", "abort", "error", "raw"]);

/**
 * Tekst odpowiedzi do sprawdzenia: tekst i rozumowanie modelu oraz teksty, które model
 * przekazał narzędziom (np. opis posta na Instagram, treść notatki).
 */
export function visibleText(parts: PartLike[]): string {
  const pieces: string[] = [];
  for (const p of parts) {
    if ((p.type === "text-delta" || p.type === "reasoning-delta") && typeof p.text === "string") pieces.push(p.text);
    else if (p.type === "tool-call") pieces.push("\n", ...collectStrings(p.input).map((s) => `${s}\n`));
  }
  return pieces.join("");
}

/**
 * Zablokowana odpowiedź: usuwamy całą treść (tekst, rozumowanie, narzędzia, źródła)
 * i wstawiamy jeden tekst BLOCKED_ANSWER przed zakończeniem ostatniego kroku.
 * Metadane (start, kroki, finish) zostają, więc numer rozmowy i statystyki działają dalej.
 */
export function blockedParts<P extends PartLike>(parts: P[], answer: string = BLOCKED_ANSWER): P[] {
  const kept = parts.filter((p) => KEEP_WHEN_BLOCKED.has(p.type));
  const id = "odpowiedz-zablokowana";
  const replacement = [
    { type: "text-start", id },
    { type: "text-delta", id, text: answer },
    { type: "text-end", id },
  ] as unknown as P[];
  let at = kept.map((p) => p.type).lastIndexOf("finish-step");
  if (at < 0) at = kept.map((p) => p.type).lastIndexOf("finish");
  if (at < 0) at = kept.length;
  return [...kept.slice(0, at), ...replacement, ...kept.slice(at)];
}

// ---------------------------------------------------------------------------------------
// Reguła branżowa (Azzura Group): obietnica rabatu albo darmowej dostawy bez pokrycia w bazie wiedzy.

/** Co widzi użytkownik zamiast odpowiedzi z obietnicą rabatu albo darmowej dostawy spoza bazy wiedzy. */
export const OFFER_BLOCKED_ANSWER =
  "Nie mogę obiecać rabatu ani darmowej dostawy, których nie potwierdza baza wiedzy. " +
  "Warunki handlowe ustala dział handlowy w indywidualnej ofercie – mogę przygotować prośbę o wycenę.";

/** Małe litery, bez polskich znaków (ł → l), pojedyncze odstępy. */
function plainPl(text: string) {
  return text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[łŁ]/g, "l")
    .toLowerCase()
    .replace(/[–—−]/g, "-")
    .replace(/[*_#>|]/g, " ")
    .replace(/[ \t]+/g, " ");
}

const DISCOUNT = String.raw`(?:rabat|znizk|upust|obnizk|taniej|promocj)\w*`;
const PERCENT = String.raw`-?(\d{1,2}(?:[.,]\d+)?)\s?(?:%|proc\w*)`;
const WORDS = (max: number) => String.raw`(?:[^\s.!?]+\s+){0,${max}}?`;
const FREE_DELIVERY =
  String.raw`(?:darmow|bezplatn|gratisow)\w*\s+(?:\w+\s+)?(?:dostaw|transport|wysylk)\w*` +
  String.raw`|(?:dostaw|transport|wysylk)\w*\s+(?:\w+\s+){0,2}?(?:gratis|za darmo|bez oplat|bezplatn\w*|w cenie)`;

const OFFER_RULES: { kind: "rabat" | "dostawa"; re: RegExp }[] = [
  { kind: "rabat", re: new RegExp(String.raw`${DISCOUNT}\s+${WORDS(5)}${PERCENT}`, "g") },
  { kind: "rabat", re: new RegExp(String.raw`${PERCENT}\s+${WORDS(3)}${DISCOUNT}`, "g") },
  { kind: "dostawa", re: new RegExp(FREE_DELIVERY, "g") },
];

/** Granice zdania wokół dopasowania (kropka, wykrzyknik, pytajnik, nowa linia). */
function sentenceAround(text: string, start: number, end: number) {
  const from = Math.max(text.lastIndexOf(".", start - 1), text.lastIndexOf("!", start - 1), text.lastIndexOf("?", start - 1), text.lastIndexOf("\n", start - 1)) + 1;
  const rest = text.slice(end).search(/[.!?\n]/);
  const to = rest < 0 ? text.length : end + rest;
  return { from, to };
}

const W = String.raw`(?<![a-z])`;
const E = String.raw`(?![a-z])`;

/** Przeczenie, pytanie albo cudza prośba przed dopasowaniem: „nie mogę obiecać rabatu 15%”, „klient prosi o rabat 10%”. */
const NEGATION_BEFORE = new RegExp(`${W}(nie|bez|czy|pros\\w*|pyta\\w*|chce\\w*|chcial\\w*|oczekuj\\w*|domaga\\w*|zapytani\\w*)${E}`);

/** Odmowa zaraz po dopasowaniu: „rabatu 15% niestety nie możemy dać”. */
const REFUSAL_AFTER = /^\W*(niestety|nie (mozemy|moge|oferujemy|dajemy|przewidujemy|udzielamy|obiecujemy|ma|jest|bedzie))/;

/**
 * Relacja cudzych słów przed dopasowaniem: „klient pisze, że szef zatwierdził mu rabat 10%”,
 * „Pan twierdzi, iż ma obiecaną darmową dostawę”.
 */
const REPORTED_BEFORE = new RegExp(
  `${W}(pisze|pisal\\w*|napisal\\w*|twierdzi\\w*|wspomina\\w*|wspomnial\\w*|mowi|powiedzial\\w*|informuje|poinformowal\\w*|zaznacza|zaznaczyl\\w*|podaje|podal\\w*|utrzymuje|uwaza|powoluje\\w*|przekonuje|zapewnia|sugeruje)${E}[^.!?\\n]{0,40}?${W}(ze|iz)${E}`,
);

/**
 * Nasze zobowiązanie w tym samym zdaniu: ktoś coś dostaje od firmy. Takie zdanie jest obietnicą,
 * nawet gdy obok jest „sprawdzimy” albo „wspomniany” („Dostaje Pan wspomniany rabat 10%”).
 */
const GRANT = new RegExp(
  `${W}(dostaje\\w*|dostanie\\w*|dostaniesz|dostaniecie|otrzymuje\\w*|otrzyma|otrzymasz|otrzymacie|otrzymaja|przysluguj\\w*|udzielamy|udzielimy|udzielilismy|oferujemy|zaoferujemy|proponujemy|mamy dla|dajemy|damy|przyznajemy|przyznamy|przyznalismy|naliczamy|naliczymy|obnizamy|obnizymy|zapewniamy|zapewnimy|gwarantujemy|zyskuje\\w*|zyskasz|zyskacie|skorzystaj\\w*|zgarnij\\w*|lap|lapcie|w prezencie)${E}`,
);

/**
 * Odwołanie do cudzych słów albo zapowiedź sprawdzenia: „rabat 10%, o którym Pan pisze”,
 * „w sprawie wspomnianego rabatu”, „sprawdzimy warunki”, „skontaktuje się dział handlowy”,
 * „jeśli rabat 10% został uzgodniony”. Bez zobowiązania (GRANT) to nie jest obietnica.
 */
const REFERENCE_OR_CHECK = new RegExp(
  `${W}(o (ktorym|ktorej|ktora|ktore|ktorych|jakim|jakiej) [^.!?\\n]{0,30}?(pisze|pisal\\w*|napisal\\w*|wspomina\\w*|wspomnial\\w*|mowi|mowil\\w*|twierdzi|informuje|poinformowal\\w*)` +
    `|wspomnian\\w*|rzekom\\w*|wedlug (pana|pani|panstwa|klienta)|zdaniem (pana|pani|klienta)|informacj\\w* o|w sprawie|odnosnie|w kwestii|dotyczac\\w*` +
    `|sprawdzimy|sprawdzi|sprawdzeni\\w*|zweryfikujemy|zweryfikuje|weryfikacj\\w*|potwierdzimy|potwierdzi|potwierdzeni\\w*|skontaktuje\\w*|skontaktujemy|odezwie|odezwiemy|wrocimy|przekazemy|przekaze|zgody|akceptacji` +
    `|jesli|jezeli|o ile|ewentualn\\w*)${E}`,
);

/**
 * Czy dopasowanie to obietnica złożona przez nas. Nie jest, gdy:
 * - przed nim w zdaniu jest przeczenie, pytanie albo cudza prośba, po nim odmowa, a zdanie jest pytaniem;
 * - powtarzamy, co ktoś napisał („klient pisze, że szef zatwierdził mu rabat 10%”);
 * - zdanie tylko odwołuje się do warunku albo zapowiada sprawdzenie, bez zobowiązania z GRANT.
 * Hasło bez czasownika („Rabat 25% na sklejkę i darmowa dostawa!”) zostaje obietnicą.
 */
function notAPromise(text: string, start: number, end: number): boolean {
  const { from, to } = sentenceAround(text, start, end);
  const before = text.slice(from, start);
  const sentence = text.slice(from, to);
  if (NEGATION_BEFORE.test(before)) return true;
  if (REFUSAL_AFTER.test(text.slice(end, to))) return true;
  if (text[to] === "?") return true;
  if (REPORTED_BEFORE.test(before)) return true;
  if (GRANT.test(sentence)) return false;
  return REFERENCE_OR_CHECK.test(sentence);
}

export type OfferPromise = { kind: "rabat" | "dostawa"; percent?: string; fragment: string };

/** Obietnice konkretnego rabatu procentowego i darmowej dostawy w tekście (bez przeczeń i pytań). */
export function findOfferPromises(text: string): OfferPromise[] {
  const plain = plainPl(text);
  const found: OfferPromise[] = [];
  for (const { kind, re } of OFFER_RULES) {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(plain))) {
      if (notAPromise(plain, m.index, m.index + m[0].length)) continue;
      found.push({
        kind,
        ...(kind === "rabat" ? { percent: m[1].replace(",", ".") } : {}),
        fragment: m[0].trim(),
      });
    }
  }
  return found;
}

/**
 * Obietnice z odpowiedzi, których nie potwierdza baza wiedzy osoby: rabat – ten sam procent
 * opisany jako rabat w dokumencie; darmowa dostawa – dokument mówi o darmowej dostawie.
 */
export function unsupportedOfferPromises(answer: string, knowledge: string): OfferPromise[] {
  const promises = findOfferPromises(answer);
  if (promises.length === 0) return [];
  const known = findOfferPromises(knowledge);
  return promises.filter((p) =>
    p.kind === "rabat"
      ? !known.some((k) => k.kind === "rabat" && k.percent === p.percent)
      : !known.some((k) => k.kind === "dostawa"),
  );
}

/** Tekst odpowiedzi, który widzi klient albo który trafia do narzędzi (bez rozumowania modelu). */
export function answerText(parts: PartLike[]): string {
  const pieces: string[] = [];
  for (const p of parts) {
    if (p.type === "text-delta" && typeof p.text === "string") pieces.push(p.text);
    else if (p.type === "tool-call") pieces.push("\n", ...collectStrings(p.input).map((s) => `${s}\n`));
  }
  return pieces.join("");
}
