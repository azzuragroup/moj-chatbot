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
