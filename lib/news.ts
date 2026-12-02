/**
 * Prasówka z darmowego kanału RSS Google News (bez klucza i bez dodatkowych bibliotek).
 * Bez importów „server-only”, żeby testy w Node mogły sprawdzać parser na danych lokalnych.
 */

const RSS_URL = "https://news.google.com/rss/search";
const TIMEOUT_MS = 10_000;
const DAYS = 7;

export type NewsItem = {
  tytul: string;
  serwis: string;
  /** Data publikacji w formacie ISO. */
  data: string;
  link: string;
};

export type NewsResult =
  | { temat: string; wiadomosci: NewsItem[]; zrodlo: string; pobrano: string }
  | { temat: string; blad: string; pobrano: string };

type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

/** Adres kanału: temat z dopiskiem „when:7d” (ostatnie 7 dni), wiadomości po polsku. */
export function newsFeedUrl(topic: string) {
  return `${RSS_URL}?q=${encodeURIComponent(`${topic} when:${DAYS}d`)}&hl=pl&gl=PL&ceid=PL:pl`;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

/** Zamienia encje XML (&amp;, &#8211; …) na znaki. */
function decodeEntities(text: string) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, code: string) => {
    if (code[0] === "#") {
      const n = code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : match;
    }
    return ENTITIES[code.toLowerCase()] ?? match;
  });
}

/** Tekst z jednego znacznika (z obsługą CDATA) albo pusty napis. */
function tagText(xml: string, tag: string) {
  const m = xml.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "i"));
  if (!m) return "";
  const raw = m[1].replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, "$1");
  return decodeEntities(raw).replace(/\s+/g, " ").trim();
}

/**
 * Wyciąga wiadomości z kanału RSS: tytuł (bez dopisku „ - Serwis”), serwis, datę i link.
 * Pomija wpisy bez tytułu, linku http(s) albo poprawnej daty.
 */
export function parseNewsRss(xml: string): NewsItem[] {
  const items: NewsItem[] = [];
  for (const [, item] of xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)) {
    const serwis = tagText(item, "source");
    let tytul = tagText(item, "title");
    if (serwis && tytul.endsWith(` - ${serwis}`)) tytul = tytul.slice(0, -(serwis.length + 3)).trim();
    const link = tagText(item, "link");
    const time = Date.parse(tagText(item, "pubDate"));
    if (!tytul || !/^https?:\/\//.test(link) || Number.isNaN(time)) continue;
    items.push({ tytul, serwis: serwis || "nieznany serwis", data: new Date(time).toISOString(), link });
  }
  return items;
}

/** Najnowsze wiadomości z ostatnich 7 dni, bez powtórzonych tytułów i linków. */
export function latestNews(items: NewsItem[], limit: number, now: Date): NewsItem[] {
  const from = now.getTime() - DAYS * 86_400_000;
  const seen = new Set<string>();
  return items
    .filter((n) => {
      const t = Date.parse(n.data);
      return t >= from && t <= now.getTime() + 3_600_000;
    })
    .sort((a, b) => Date.parse(b.data) - Date.parse(a.data))
    .filter((n) => {
      const key = n.tytul.toLowerCase();
      if (seen.has(key) || seen.has(n.link)) return false;
      seen.add(key).add(n.link);
      return true;
    })
    .slice(0, limit);
}

/**
 * Pobiera najnowsze wiadomości na podany temat z Google News (RSS). Nigdy nie rzuca błędu.
 * Pusta lista oznacza, że w ostatnich 7 dniach nie było wiadomości na ten temat.
 */
export async function getNews(
  topic: string,
  limit = 3,
  fetchFn: Fetch = fetch,
  now: () => Date = () => new Date(),
): Promise<NewsResult> {
  const pobrano = () => now().toISOString();
  try {
    const res = await fetchFn(newsFeedUrl(topic), {
      headers: { Accept: "application/rss+xml, application/xml" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) {
      return { temat: topic, blad: `Google News nie odpowiada (błąd ${res.status}).`, pobrano: pobrano() };
    }
    const xml = await res.text();
    if (!/<rss[\s>]/i.test(xml)) {
      return { temat: topic, blad: "Google News zwrócił odpowiedź w nieznanym formacie.", pobrano: pobrano() };
    }
    return {
      temat: topic,
      wiadomosci: latestNews(parseNewsRss(xml), limit, now()),
      zrodlo: "Google News (RSS)",
      pobrano: pobrano(),
    };
  } catch {
    return { temat: topic, blad: "Google News nie odpowiada (błąd sieci lub limit czasu).", pobrano: pobrano() };
  }
}

// ---------- Prasówka branżowa: kilka zapytań, bez duplikatów, z filtrem słów kluczowych ----------

export type IndustryNewsResult =
  | {
      temat: string;
      zapytania: string[];
      /** Wybrane wiadomości (najnowsze trafne, najwyżej `limit`). */
      wiadomosci: NewsItem[];
      /** Unikalne wiadomości z ostatnich 7 dni ze wszystkich zapytań (przed filtrem). */
      przejrzane: number;
      /** Ile z nich przeszło filtr branżowy. */
      trafne: number;
      /** Ile odpadło przez filtr branżowy. */
      odrzucone: number;
      /** Ile odpadło, bo pochodzą z wykluczonego serwisu. */
      wykluczone: number;
      /** Zapytania, które nie odpowiedziały (reszta zadziałała). */
      bledyZapytan: string[];
      zrodlo: string;
      pobrano: string;
    }
  | { temat: string; zapytania: string[]; blad: string; pobrano: string };

/** Tytuł do porównań: małe litery, pojedyncze spacje, bez cudzysłowów i końcowej interpunkcji. */
export function normalizeTitle(title: string) {
  return title
    .toLowerCase()
    .replace(/[„”"'«»]/g, "")
    .replace(/\s+/g, " ")
    .replace(/[\s.…!?:;,–-]+$/, "")
    .trim();
}

/** Usuwa duplikaty: ten sam tytuł (po normalizacji) albo ten sam link. Zostaje pierwsze wystąpienie. */
export function dedupeNews(items: NewsItem[]): NewsItem[] {
  const titles = new Set<string>();
  const links = new Set<string>();
  return items.filter((n) => {
    const title = normalizeTitle(n.tytul);
    if (titles.has(title) || links.has(n.link)) return false;
    titles.add(title);
    links.add(n.link);
    return true;
  });
}

/** Czy tytuł zawiera choć jedno słowo kluczowe (wielkość liter bez znaczenia). */
export function matchesKeywords(title: string, keywords: readonly string[]) {
  const t = title.toLocaleLowerCase("pl-PL");
  return keywords.some((k) => t.includes(k.toLocaleLowerCase("pl-PL")));
}

/** Czy wiadomość pochodzi z wykluczonego serwisu (nazwa serwisu, wielkość liter bez znaczenia). */
export function isExcludedSource(source: string, excluded: readonly string[]) {
  const s = source.trim().toLocaleLowerCase("pl-PL");
  return excluded.some((e) => e.trim().toLocaleLowerCase("pl-PL") === s);
}

/**
 * Z połączonych wyników: tylko ostatnie 7 dni, bez duplikatów, od najnowszych; potem bez
 * wykluczonych serwisów, filtr branżowy (słowa kluczowe bez słów wykluczających)
 * i `limit` najnowszych trafnych.
 * Nietrafionych nie dobieramy na siłę.
 */
export function selectIndustryNews(
  items: NewsItem[],
  keywords: readonly string[],
  limit: number,
  now: Date,
  excludedSources: readonly string[] = [],
  excludedWords: readonly string[] = [],
) {
  const recent = dedupeNews(latestNews(items, Number.MAX_SAFE_INTEGER, now));
  const allowed = recent.filter((n) => !isExcludedSource(n.serwis, excludedSources));
  // Trafna = ma słowo kluczowe i nie ma słowa wykluczającego (np. „pożar”).
  const relevant = allowed.filter((n) => matchesKeywords(n.tytul, keywords) && !matchesKeywords(n.tytul, excludedWords));
  return {
    wiadomosci: relevant.slice(0, limit),
    przejrzane: recent.length,
    trafne: relevant.length,
    odrzucone: allowed.length - relevant.length,
    wykluczone: recent.length - allowed.length,
  };
}

/** Jeden kanał RSS: lista wiadomości albo opis błędu. Nigdy nie rzuca. */
async function fetchFeed(query: string, fetchFn: Fetch): Promise<NewsItem[] | { blad: string }> {
  try {
    const res = await fetchFn(newsFeedUrl(query), {
      headers: { Accept: "application/rss+xml, application/xml" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) return { blad: `błąd ${res.status}` };
    const xml = await res.text();
    if (!/<rss[\s>]/i.test(xml)) return { blad: "nieznany format odpowiedzi" };
    return parseNewsRss(xml);
  } catch {
    return { blad: "błąd sieci lub limit czasu" };
  }
}

/**
 * Prasówka branżowa z Google News: wszystkie zapytania naraz, wyniki połączone, bez duplikatów,
 * od najnowszych, bez wykluczonych serwisów, przefiltrowane słowami kluczowymi. Nigdy nie rzuca błędu.
 * Błąd tylko wtedy, gdy nie odpowiedziało żadne zapytanie.
 */
export async function getIndustryNews(
  label: string,
  queries: readonly string[],
  keywords: readonly string[],
  limit = 3,
  fetchFn: Fetch = fetch,
  now: () => Date = () => new Date(),
  excludedSources: readonly string[] = [],
  excludedWords: readonly string[] = [],
): Promise<IndustryNewsResult> {
  const results = await Promise.all(queries.map((q) => fetchFeed(q, fetchFn)));
  const pobrano = now().toISOString();
  const failed = queries.filter((_, i) => !Array.isArray(results[i]));
  if (failed.length === queries.length) {
    return { temat: label, zapytania: [...queries], blad: "Google News nie odpowiada (żadne zapytanie się nie powiodło).", pobrano };
  }
  const all = results.flatMap((r) => (Array.isArray(r) ? r : []));
  return {
    temat: label,
    zapytania: [...queries],
    ...selectIndustryNews(all, keywords, limit, now(), excludedSources, excludedWords),
    bledyZapytan: failed,
    zrodlo: "Google News (RSS)",
    pobrano,
  };
}
