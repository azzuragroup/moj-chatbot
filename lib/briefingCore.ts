/**
 * Poranny briefing – czyste funkcje (bez sieci, bazy i modelu), testowane bezpośrednio w Node.
 * Pobieranie danych, model i zapis są w lib/briefing.ts.
 */
import type { CurrencyResult } from "./currency";
import type { IndustryNewsResult, NewsItem } from "./news";
import type { WeatherResult } from "./weather";

// ---------- Ustawienia briefingu: wszystko, co dotyczy firmy, zmieniasz tutaj ----------

/** Krótki opis firmy – trafia do instrukcji modelu (lib/prompt.ts, BRIEFING_INSTRUCTIONS). */
export const BRIEFING_COMPANY =
  "Azzura Group z Rzeszowa – importer materiałów budowlanych: płyty elewacyjne i cementowe, " +
  "drewno elewacyjne, poliwęglan i panele ścienne. Sprzedaje w Polsce, Czechach, na Słowacji, " +
  "w Niemczech i na Węgrzech. Klienci: architekci, wykonawcy, dystrybutorzy i inwestorzy.";
/** Miasto pogody – siedziba firmy. */
export const BRIEFING_CITY = "Rzeszów";
/** Waluty z kursem średnim NBP. */
export const BRIEFING_CURRENCIES = ["EUR", "USD"] as const;
/**
 * Prasówka: zapytania do kanału RSS Google News (ostatnie 7 dni). Frazy w cudzysłowie = dokładne
 * dopasowanie. Wyniki są łączone, bez duplikatów, od najnowszych.
 */
export const BRIEFING_NEWS_QUERIES = [
  '"materiały budowlane"',
  '"ceny materiałów budowlanych"',
  '"płyty elewacyjne" OR "elewacje"',
  '"branża budowlana"',
];
/**
 * Filtr branżowy: zostaje tylko wiadomość, której tytuł zawiera choć jeden z tych fragmentów
 * (wielkość liter bez znaczenia, „budowl” pasuje do „budowlanych”, „budowlana” itd.).
 */
export const BRIEFING_NEWS_KEYWORDS = [
  "budowl",
  "budownict",
  "materiał",
  "elewac",
  "płyt",
  "cement",
  "beton",
  "drewn",
  "sklejk",
  "poliwęglan",
  "ognioodporn",
  "deweloper",
  "wykonawc",
  "remont",
  "mieszkaniow",
];
/**
 * Słowa wykluczające: tytuł z choć jednym z tych fragmentów odpada, nawet gdy ma słowo kluczowe
 * (np. „Pożar samochodu. Ogień objął elewację” to zdarzenie, a nie wiadomość z branży).
 * Fragmenty jak przy słowach kluczowych: „wypadk” pasuje do „wypadku”, „zgin” do „zginął”, „zginęli”.
 */
export const BRIEFING_NEWS_EXCLUDED_WORDS = [
  "pożar",
  "wypad",
  "policj",
  "zgin",
  "śmier",
  "zmarł",
  "ranny",
  "kradzie",
  "złodziej",
  "katastrof",
];
/**
 * Serwisy wykluczone z prasówki (nazwa serwisu z Google News, wielkość liter bez znaczenia).
 * Np. serwisy zagraniczne, których tytuły przechodzą filtr słów, ale nie dotyczą rynku Azzura Group.
 */
export const BRIEFING_NEWS_EXCLUDED_SOURCES = ["Vietnam.vn"];
/** Nazwa sekcji z wiadomościami w briefingu. */
export const BRIEFING_NEWS_SECTION = "Wiadomości z branży budowlanej";
export const BRIEFING_NEWS_LIMIT = 3;

export type BriefingTrigger = "ręcznie" | "cron" | "webhook";

/** ok – wszystkie źródła odpowiedziały; częściowy – część nie; błąd – żadne (bez wywołania modelu). */
export type BriefingStatus = "ok" | "częściowy" | "błąd";

/** Źródła, których awarię można zasymulować lokalnie (nagłówek x-symuluj-awarie, tylko tryb deweloperski). */
export const SOURCE_OUTAGES = ["pogoda", "kursy", "wiadomosci"] as const;
export type SourceOutage = (typeof SOURCE_OUTAGES)[number];

const OUTAGE_NAMES: Record<SourceOutage, string> = {
  pogoda: "pogoda (Open-Meteo)",
  kursy: "kursy (NBP)",
  wiadomosci: "wiadomości (Google News)",
};

/** Komunikat symulowanej awarii – briefing mówi wprost, że to test. */
export function simulatedOutageMessage(source: SourceOutage) {
  return `Źródło ${OUTAGE_NAMES[source]} nie odpowiada (symulowana awaria – test lokalny).`;
}

/**
 * Lista symulowanych awarii z nagłówka, np. „kursy” albo „pogoda,kursy”; „wszystko” = wszystkie źródła.
 * Nieznane nazwy są pomijane.
 */
export function parseSimulatedOutages(header: string | null | undefined): SourceOutage[] {
  if (!header) return [];
  const names = header.toLowerCase().split(",").map((n) => n.trim().replace("wiadomości", "wiadomosci"));
  if (names.includes("wszystko")) return [...SOURCE_OUTAGES];
  return SOURCE_OUTAGES.filter((source) => names.includes(source));
}

/** Dane źródłowe briefingu – zapisywane w kolumnie sources (jsonb). */
export type BriefingSources = {
  data: string;
  pogoda: WeatherResult;
  waluty: CurrencyResult[];
  prasowka: IndustryNewsResult;
};

const plDate = (iso: string, withWeekday = false) =>
  new Intl.DateTimeFormat("pl-PL", {
    timeZone: "Europe/Warsaw",
    ...(withWeekday ? { weekday: "long" as const } : {}),
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(iso));

const num = (n: number, digits = 1) => n.toLocaleString("pl-PL", { maximumFractionDigits: digits });

/** Czego brakuje w danych – te zdania trafiają do modelu i do treści briefingu. */
export function missingParts(s: BriefingSources): string[] {
  const missing: string[] = [];
  if ("blad" in s.pogoda) missing.push(`Pogoda dla miasta ${BRIEFING_CITY}: ${s.pogoda.blad}`);
  for (const [i, w] of s.waluty.entries()) {
    if ("blad" in w) missing.push(`Kurs ${BRIEFING_CURRENCIES[i] ?? "waluty"}: ${w.blad}`);
  }
  if ("blad" in s.prasowka) missing.push(`Wiadomości: ${s.prasowka.blad}`);
  else if (s.prasowka.wiadomosci.length === 0) {
    missing.push("Wiadomości: brak trafnych wiadomości z branży budowlanej z ostatnich 7 dni.");
  } else if (s.prasowka.wiadomosci.length < BRIEFING_NEWS_LIMIT) {
    missing.push(`Wiadomości: ${newsCountLabel(s.prasowka.wiadomosci.length)} z branży budowlanej z ostatnich 7 dni (zamiast ${BRIEFING_NEWS_LIMIT}).`);
  }
  return missing;
}

/** „Znaleziono tylko 1 trafną wiadomość” / „2 trafne wiadomości” / „5 trafnych wiadomości”. */
export function newsCountLabel(n: number) {
  const form =
    n === 1 ? "trafną wiadomość" : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? "trafne wiadomości" : "trafnych wiadomości";
  return `znaleziono tylko ${n} ${form}`;
}

/** Źródła, które nie odpowiedziały (pole „blad”). Brak trafnych wiadomości to nie awaria źródła. */
export function failedSources(s: BriefingSources): string[] {
  const failed: string[] = [];
  if ("blad" in s.pogoda) failed.push("pogoda");
  if (s.waluty.some((w) => "blad" in w)) failed.push("kursy");
  if ("blad" in s.prasowka) failed.push("wiadomości");
  return failed;
}

/** Status briefingu: błąd, gdy nie ma z czego go zrobić; częściowy, gdy któreś źródło nie odpowiedziało. */
export function briefingStatus(s: BriefingSources): BriefingStatus {
  if (!hasAnyData(s)) return "błąd";
  return failedSources(s).length > 0 ? "częściowy" : "ok";
}

/** Czy jest z czego zrobić briefing (choć jedno źródło odpowiedziało). */
export function hasAnyData(s: BriefingSources) {
  return (
    !("blad" in s.pogoda) ||
    s.waluty.some((w) => !("blad" in w)) ||
    (!("blad" in s.prasowka) && s.prasowka.wiadomosci.length > 0)
  );
}

/** Dane dla modelu: same fakty, bez linków (linki dopisuje kod). */
export function buildBriefingPrompt(s: BriefingSources): string {
  const lines: string[] = [`Dzisiaj: ${plDate(s.data, true)}.`, ""];

  if (!("blad" in s.pogoda)) {
    const p = s.pogoda;
    const today = p.prognoza[0];
    lines.push(
      `Pogoda (${p.miasto}): teraz ${num(p.teraz.temperaturaC)}°C, odczuwalna ${num(p.teraz.odczuwalnaC)}°C, ${p.teraz.opis}, wiatr ${num(p.teraz.wiatrKmh)} km/h.`,
    );
    if (today) {
      lines.push(
        `Prognoza na dziś: ${today.opis}, od ${num(today.tempMinC)} do ${num(today.tempMaxC)}°C` +
          (today.szansaOpaduProc === null ? "." : `, szansa opadów ${today.szansaOpaduProc}%.`),
      );
    }
  }

  const rates = s.waluty.filter((w): w is Extract<CurrencyResult, { kod: string }> => !("blad" in w));
  if (rates.length > 0) {
    lines.push(
      `Kursy średnie NBP: ${rates.map((w) => `1 ${w.kod} = ${num(w.kursSredniPLN, 4)} zł (tabela z ${w.dataKursu})`).join(", ")}.`,
    );
  }

  if (!("blad" in s.prasowka) && s.prasowka.wiadomosci.length > 0) {
    lines.push("", `${BRIEFING_NEWS_SECTION} (najnowsze):`);
    s.prasowka.wiadomosci.forEach((n, i) => lines.push(`${i + 1}. ${n.tytul} (${n.serwis}, ${plDate(n.data)})`));
  }

  const missing = missingParts(s);
  if (missing.length > 0) lines.push("", "Brakuje:", ...missing.map((m) => `- ${m}`));

  return `<dane>\n${lines.join("\n")}\n</dane>`;
}

/** Dzieli tekst na zdania (tak samo jak completeSentences w lib/travelHelpers.ts). */
export function splitSentences(text: string): string[] {
  return text
    .replace(/\s+/g, " ")
    .trim()
    .split(/(?<=[.!?…]["”»)]?)\s+(?=[A-ZĄĆĘŁŃÓŚŹŻ0-9„"])/)
    .filter(Boolean);
}

/**
 * Sprawdza podsumowanie modelu: 4–5 pełnych zdań i żadnych linków (linki dopisuje kod).
 * Zwraca gotowy tekst albo opis problemu.
 */
export function checkSummary(text: string): { ok: true; text: string } | { ok: false; problem: string } {
  const clean = text.trim();
  if (!clean) return { ok: false, problem: "pusta odpowiedź" };
  if (/https?:\/\/|www\./i.test(clean)) return { ok: false, problem: "model dopisał link" };
  if (!/[.!?…]["”»)]?$/.test(clean)) return { ok: false, problem: "urwane ostatnie zdanie" };
  const sentences = splitSentences(clean);
  if (sentences.length < 4 || sentences.length > 5) {
    return { ok: false, problem: `${sentences.length} zdań zamiast 4–5` };
  }
  return { ok: true, text: sentences.join(" ") };
}

function newsLines(items: NewsItem[]) {
  return items.flatMap((n, i) => [`${i + 1}. ${n.tytul} – ${n.serwis}, ${plDate(n.data)}`, `   ${n.link}`]);
}

/** Pełna treść briefingu: podsumowanie modelu, braki i wiadomości z linkami z kanału RSS. */
export function formatBriefing(summary: string, s: BriefingSources): string {
  const partial = briefingStatus(s) === "częściowy";
  const parts = [`Poranny briefing${partial ? " (częściowy)" : ""} – ${plDate(s.data, true)}`, "", summary];

  const missing = missingParts(s);
  if (missing.length > 0) parts.push("", "Czego brakuje:", ...missing.map((m) => `- ${m}`));

  if (!("blad" in s.prasowka) && s.prasowka.wiadomosci.length > 0) {
    parts.push("", BRIEFING_NEWS_SECTION, ...newsLines(s.prasowka.wiadomosci));
  }
  if (!("blad" in s.prasowka) && typeof s.prasowka.przejrzane === "number") {
    const p = s.prasowka;
    parts.push(
      "",
      `Filtr branżowy: przejrzano ${p.przejrzane} wiadomości z ${p.zapytania.length} zapytań – ${p.trafne} trafnych, ${p.odrzucone} odrzuconych jako spoza branży` +
        (p.wykluczone ? `, ${p.wykluczone} z wykluczonych serwisów.` : "."),
    );
  }
  return parts.join("\n");
}

/** Treść wpisu ze statusem „błąd”: żadne źródło nie dało danych, więc model nie był wywołany. */
export function formatBriefingError(s: BriefingSources): string {
  return [
    `Poranny briefing – ${plDate(s.data, true)}`,
    "",
    "Briefing nie powstał: żadne źródło nie dało danych, więc podsumowanie nie zostało przygotowane.",
    "",
    "Przyczyny:",
    ...missingParts(s).map((m) => `- ${m}`),
  ].join("\n");
}

export type BriefingBlock =
  | { type: "text"; text: string }
  | { type: "news"; nr: string; title: string; meta: string; url: string };

/**
 * Dzieli treść wpisu na zwykły tekst i wiadomości, żeby strona /briefings pokazała
 * tytuł jako odnośnik zamiast długiego adresu Google News. Wiadomość to linia
 * „1. Tytuł – Serwis, data”, a pod nią linia z samym adresem http(s).
 */
export function splitBriefingContent(content: string): BriefingBlock[] {
  const lines = content.split("\n");
  const blocks: BriefingBlock[] = [];
  let text: string[] = [];
  const flush = () => {
    if (text.length) blocks.push({ type: "text", text: text.join("\n") });
    text = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const item = lines[i].match(/^(\d+)\.\s+(.+)$/);
    const url = lines[i + 1]?.trim();
    if (item && url && /^https?:\/\/\S+$/.test(url)) {
      flush();
      const body = item[2];
      const cut = body.lastIndexOf(" – ");
      blocks.push({
        type: "news",
        nr: item[1],
        title: cut > 0 ? body.slice(0, cut) : body,
        meta: cut > 0 ? body.slice(cut + 3) : "",
        url,
      });
      i++;
    } else {
      text.push(lines[i]);
    }
  }
  flush();
  return blocks;
}
