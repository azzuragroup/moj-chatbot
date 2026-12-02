// Testy porannego briefingu: prasówka RSS, sprawdzanie podsumowania, treść i sekret automatu. Bez sieci.
import assert from "node:assert/strict";
import { test } from "node:test";
import { dedupeNews, getIndustryNews, getNews, isExcludedSource, latestNews, matchesKeywords, newsFeedUrl, normalizeTitle, parseNewsRss, selectIndustryNews } from "../lib/news.ts";
import { BRIEFING_NEWS_EXCLUDED_SOURCES, BRIEFING_NEWS_EXCLUDED_WORDS, BRIEFING_NEWS_KEYWORDS, BRIEFING_NEWS_QUERIES, BRIEFING_NEWS_SECTION, briefingStatus, buildBriefingPrompt, checkSummary, formatBriefing, formatBriefingError, hasAnyData, missingParts, newsCountLabel, parseSimulatedOutages, simulatedOutageMessage, splitBriefingContent } from "../lib/briefingCore.ts";
import { hasValidBearer } from "../lib/automationAuth.ts";

const NOW = new Date("2026-12-01T06:00:00Z");

const item = (title, source, date, link) =>
  `<item><title>${title} - ${source}</title><link>${link}</link><pubDate>${date}</pubDate>` +
  `<description>&lt;a href="${link}"&gt;x&lt;/a&gt;</description><source url="https://x.pl">${source}</source></item>`;

const RSS = `<?xml version="1.0"?><rss version="2.0"><channel><title>t</title>
${item("AI w małej firmie &amp; księgowość", "Rzeczpospolita", "Mon, 30 Nov 2026 08:00:00 GMT", "https://news.google.com/rss/articles/A?oc=5")}
${item("Stara wiadomość", "Onet", "Mon, 16 Nov 2026 08:00:00 GMT", "https://news.google.com/rss/articles/B?oc=5")}
${item("Najnowsza: chatboty dla sklepów", "Business Insider Polska", "Tue, 01 Dec 2026 05:00:00 GMT", "https://news.google.com/rss/articles/C?oc=5")}
${item("Trzecia wiadomość", "PAP", "Sat, 28 Nov 2026 10:00:00 GMT", "https://news.google.com/rss/articles/D?oc=5")}
${item("Czwarta wiadomość", "PAP", "Fri, 27 Nov 2026 10:00:00 GMT", "https://news.google.com/rss/articles/E?oc=5")}
<item><title>Bez linku</title><pubDate>Tue, 01 Dec 2026 05:00:00 GMT</pubDate></item>
</channel></rss>`;

const rss = (body, status = 200) => new Response(body, { status, headers: { "content-type": "application/xml" } });

test("adres kanału: temat i „when:7d” zakodowane w adresie", () => {
  const url = newsFeedUrl("sztuczna inteligencja w małych firmach");
  assert.ok(url.startsWith("https://news.google.com/rss/search?q=sztuczna%20inteligencja%20w%20ma%C5%82ych%20firmach%20when%3A7d"));
  assert.ok(url.endsWith("&hl=pl&gl=PL&ceid=PL:pl"));
});

test("parser RSS: tytuł bez dopisku serwisu, encje, serwis, data i link", () => {
  const items = parseNewsRss(RSS);
  assert.equal(items.length, 5);
  assert.deepEqual(items[0], {
    tytul: "AI w małej firmie & księgowość",
    serwis: "Rzeczpospolita",
    data: "2026-11-30T08:00:00.000Z",
    link: "https://news.google.com/rss/articles/A?oc=5",
  });
});

test("trzy najnowsze z ostatnich 7 dni, od najnowszej", () => {
  const top = latestNews(parseNewsRss(RSS), 3, NOW);
  assert.deepEqual(top.map((n) => n.tytul), ["Najnowsza: chatboty dla sklepów", "AI w małej firmie & księgowość", "Trzecia wiadomość"]);
});

test("getNews: brak wiadomości, błąd HTTP i błąd sieci nie rzucają wyjątku", async () => {
  const empty = await getNews("temat", 3, async () => rss(`<rss version="2.0"><channel></channel></rss>`), () => NOW);
  assert.deepEqual(empty.wiadomosci, []);
  const http = await getNews("temat", 3, async () => rss("", 503), () => NOW);
  assert.match(http.blad, /503/);
  const net = await getNews("temat", 3, async () => { throw new TypeError("fetch failed"); }, () => NOW);
  assert.match(net.blad, /nie odpowiada/);
  const html = await getNews("temat", 3, async () => rss("<html></html>"), () => NOW);
  assert.match(html.blad, /formacie/);
});

const WEATHER = {
  miasto: "Rzeszów",
  teraz: { czasPomiaru: "2026-12-01T07:00", opis: "pochmurno", temperaturaC: 1.2, odczuwalnaC: -2.5, opadyMm: 0, wiatrKmh: 12 },
  prognoza: [{ data: "2026-12-01", opis: "słaby śnieg", tempMaxC: 2, tempMinC: -3, szansaOpaduProc: 60 }],
  zrodlo: "Open-Meteo",
  pobrano: NOW.toISOString(),
};
const EUR = { waluta: "euro", kod: "EUR", kursSredniPLN: 4.2512, tabelaNBP: "A", dataKursu: "2026-11-30", zrodlo: "NBP", pobrano: "" };
const USD = { waluta: "dolar", kod: "USD", kursSredniPLN: 3.9876, tabelaNBP: "A", dataKursu: "2026-11-30", zrodlo: "NBP", pobrano: "" };
const NEWS = { temat: BRIEFING_NEWS_SECTION, zapytania: BRIEFING_NEWS_QUERIES, wiadomosci: latestNews(parseNewsRss(RSS), 3, NOW), przejrzane: 4, trafne: 3, odrzucone: 1, wykluczone: 0, bledyZapytan: [], zrodlo: "Google News (RSS)", pobrano: "" };
const FULL = { data: NOW.toISOString(), pogoda: WEATHER, waluty: [EUR, USD], prasowka: NEWS };

test("dane dla modelu: pogoda, kursy i tytuły, bez linków", () => {
  const prompt = buildBriefingPrompt(FULL);
  assert.match(prompt, /^<dane>/);
  assert.match(prompt, /Rzeszów/);
  assert.match(prompt, /1 EUR = 4,2512 zł/);
  assert.match(prompt, /Najnowsza: chatboty dla sklepów/);
  assert.doesNotMatch(prompt, /https?:\/\//);
  assert.doesNotMatch(prompt, /Brakuje/);
});

test("braki: źródło nie odpowiada albo brak wiadomości – briefing mówi to wprost", () => {
  const partial = {
    ...FULL,
    waluty: [EUR, { blad: "NBP nie odpowiada.", pobrano: "" }],
    prasowka: { ...NEWS, wiadomosci: [] },
  };
  const missing = missingParts(partial);
  assert.equal(missing.length, 2);
  assert.match(missing[0], /Kurs USD: NBP nie odpowiada/);
  assert.match(missing[1], /brak trafnych wiadomości z branży budowlanej/);
  assert.match(buildBriefingPrompt(partial), /Brakuje:/);
  const content = formatBriefing("Zdanie.", partial);
  assert.match(content, /Czego brakuje:/);
  assert.doesNotMatch(content, /\nWiadomości z branży budowlanej\n/);
  assert.equal(hasAnyData(partial), true);
});

test("żadne źródło nie odpowiedziało – nie ma z czego zrobić briefingu", () => {
  const none = {
    ...FULL,
    pogoda: { blad: "x", pobrano: "" },
    waluty: [{ blad: "x", pobrano: "" }, { blad: "x", pobrano: "" }],
    prasowka: { temat: "t", blad: "x", pobrano: "" },
  };
  assert.equal(hasAnyData(none), false);
});

test("podsumowanie: 4–5 pełnych zdań, bez linków", () => {
  const four = "Dziś w Warszawie pochmurno. Euro kosztuje 4,25 zł. Dolar kosztuje 3,99 zł. Firmy testują chatboty.";
  assert.deepEqual(checkSummary(four), { ok: true, text: four });
  assert.equal(checkSummary("Jedno zdanie. Drugie zdanie. Trzecie.").ok, false);
  assert.equal(checkSummary(`${four} Piąte. Szóste.`).ok, false);
  assert.match(checkSummary(`${four} Więcej na https://example.com.`).problem, /link/);
  assert.match(checkSummary(`${four} A potem`).problem, /urwane/);
  assert.equal(checkSummary("").ok, false);
});

test("treść: linki dokładnie z kanału RSS dopisuje kod", () => {
  const content = formatBriefing("Podsumowanie.", FULL);
  assert.match(content, /^Poranny briefing – wtorek, 1 grudnia 2026/);
  for (const n of NEWS.wiadomosci) assert.ok(content.includes(`   ${n.link}`));
  assert.match(content, /1\. Najnowsza: chatboty dla sklepów – Business Insider Polska, 1 grudnia 2026/);
});

test("sekret automatu: tylko „Bearer ” + sekret, brak zmiennej = odmowa", () => {
  assert.equal(hasValidBearer("Bearer abc123", "abc123"), true);
  assert.equal(hasValidBearer("Bearer abc12", "abc123"), false);
  assert.equal(hasValidBearer("abc123", "abc123"), false);
  assert.equal(hasValidBearer("bearer abc123", "abc123"), false);
  assert.equal(hasValidBearer(null, "abc123"), false);
  assert.equal(hasValidBearer("Bearer ", ""), false);
  assert.equal(hasValidBearer("Bearer undefined", undefined), false);
});

test("status: ok, częściowy (źródło nie odpowiada) i błąd (żadne źródło)", () => {
  assert.equal(briefingStatus(FULL), "ok");
  const noRates = { ...FULL, waluty: [{ blad: simulatedOutageMessage("kursy"), pobrano: "" }, { blad: simulatedOutageMessage("kursy"), pobrano: "" }] };
  assert.equal(briefingStatus(noRates), "częściowy");
  assert.match(formatBriefing("Zdanie.", noRates), /^Poranny briefing \(częściowy\) – /);
  assert.match(formatBriefing("Zdanie.", noRates), /Kurs EUR: Źródło kursy \(NBP\) nie odpowiada \(symulowana awaria/);
  // Brak wiadomości na temat to nie awaria źródła.
  assert.equal(briefingStatus({ ...FULL, prasowka: { ...NEWS, wiadomosci: [] } }), "ok");
  const none = {
    ...FULL,
    pogoda: { blad: "Open-Meteo nie odpowiada.", pobrano: "" },
    waluty: [{ blad: "x", pobrano: "" }, { blad: "x", pobrano: "" }],
    prasowka: { temat: "t", blad: "Google News nie odpowiada.", pobrano: "" },
  };
  assert.equal(briefingStatus(none), "błąd");
  const err = formatBriefingError(none);
  assert.match(err, /Briefing nie powstał/);
  assert.match(err, /Przyczyny:\n- Pogoda dla miasta Rzeszów: Open-Meteo nie odpowiada\./);
});

test("symulowana awaria: nazwy źródeł z nagłówka", () => {
  assert.deepEqual(parseSimulatedOutages("kursy"), ["kursy"]);
  assert.deepEqual(parseSimulatedOutages(" Pogoda , kursy "), ["pogoda", "kursy"]);
  assert.deepEqual(parseSimulatedOutages("wiadomości"), ["wiadomosci"]);
  assert.deepEqual(parseSimulatedOutages("wszystko"), ["pogoda", "kursy", "wiadomosci"]);
  assert.deepEqual(parseSimulatedOutages("baza,xyz"), []);
  assert.deepEqual(parseSimulatedOutages(null), []);
});

// ---------- Prasówka branżowa: duplikaty, filtr i kilka zapytań ----------

const n = (tytul, data, link, serwis = "Serwis") => ({ tytul, serwis, data, link });

test("duplikaty: ten sam tytuł (po normalizacji) albo ten sam link – zostaje pierwsze", () => {
  const items = [
    n("Ceny materiałów budowlanych rosną", "2026-11-30T08:00:00.000Z", "https://x/1"),
    n("  ceny MATERIAŁÓW budowlanych rosną. ", "2026-11-30T09:00:00.000Z", "https://x/2"),
    n("Zupełnie inny tytuł", "2026-11-29T08:00:00.000Z", "https://x/1"),
    n("„Deweloperzy” zwalniają", "2026-11-28T08:00:00.000Z", "https://x/3"),
    n("Deweloperzy zwalniają", "2026-11-28T09:00:00.000Z", "https://x/4"),
  ];
  assert.deepEqual(dedupeNews(items).map((i) => i.link), ["https://x/1", "https://x/3"]);
  assert.equal(normalizeTitle("  Rynek  „BETONU” – "), "rynek betonu");
});

test("filtr branżowy: słowo kluczowe w tytule, wielkość liter bez znaczenia", () => {
  assert.equal(matchesKeywords("CENY CEMENTU w górę", BRIEFING_NEWS_KEYWORDS), true);
  assert.equal(matchesKeywords("Płyty elewacyjne z włókna", BRIEFING_NEWS_KEYWORDS), true);
  assert.equal(matchesKeywords("Branża budowlana w Q4", BRIEFING_NEWS_KEYWORDS), true);
  assert.equal(matchesKeywords("Polska potrzebuje nowych elektrowni gazowych", BRIEFING_NEWS_KEYWORDS), false);
  assert.equal(matchesKeywords("Ukraina ma być jak Polska. Nowy format współpracy", BRIEFING_NEWS_KEYWORDS), false);
});

test("wybór: ostatnie 7 dni, bez duplikatów, od najnowszych, tylko trafne – bez dobierania na siłę", () => {
  const items = [
    n("Elektrownie gazowe potrzebne od zaraz", "2026-12-01T05:30:00.000Z", "https://x/a"),
    n("Rynek mieszkaniowy hamuje", "2026-12-01T05:00:00.000Z", "https://x/b"),
    n("Rynek mieszkaniowy hamuje", "2026-12-01T04:00:00.000Z", "https://x/b2"),
    n("Ukraina i Polska: nowy format", "2026-11-30T10:00:00.000Z", "https://x/c"),
    n("Beton coraz droższy", "2026-11-29T10:00:00.000Z", "https://x/d"),
    n("Stary tekst o elewacjach", "2026-11-20T10:00:00.000Z", "https://x/e"),
  ];
  const r = selectIndustryNews(items, BRIEFING_NEWS_KEYWORDS, 3, NOW);
  assert.deepEqual(r.wiadomosci.map((i) => i.tytul), ["Rynek mieszkaniowy hamuje", "Beton coraz droższy"]);
  assert.equal(r.przejrzane, 4);
  assert.equal(r.trafne, 2);
  assert.equal(r.odrzucone, 2);
  assert.equal(r.wykluczone, 0);
});

test("wykluczone serwisy: odpadają przed filtrem słów, liczone osobno", () => {
  const items = [
    n("Policja nasiliła kontrole pojazdów z materiałami budowlanymi", "2026-12-01T05:30:00.000Z", "https://x/v", "Vietnam.vn"),
    n("Ceny cementu w górę", "2026-12-01T05:00:00.000Z", "https://x/c", "Rzeczpospolita"),
    n("Elektrownie gazowe", "2026-11-30T05:00:00.000Z", "https://x/g", "wnp.pl"),
  ];
  const r = selectIndustryNews(items, BRIEFING_NEWS_KEYWORDS, 3, NOW, BRIEFING_NEWS_EXCLUDED_SOURCES);
  assert.deepEqual(r.wiadomosci.map((i) => i.serwis), ["Rzeczpospolita"]);
  assert.deepEqual([r.przejrzane, r.trafne, r.odrzucone, r.wykluczone], [3, 1, 1, 1]);
  assert.equal(isExcludedSource(" VIETNAM.VN ", ["Vietnam.vn"]), true);
  assert.equal(isExcludedSource("Vietnam Investment Review", ["Vietnam.vn"]), false);
  const content = formatBriefing("Zdanie.", { ...FULL, prasowka: { ...NEWS, ...r } });
  assert.match(content, /1 trafnych, 1 odrzuconych jako spoza branży, 1 z wykluczonych serwisów\./);
});

test("kilka zapytań: wyniki połączone bez duplikatów; jedno zapytanie z błędem nie psuje reszty", async () => {
  const feed = (...items) => `<rss version="2.0"><channel>${items.join("")}</channel></rss>`;
  const A = item("Ceny materiałów budowlanych w listopadzie", "Rzeczpospolita", "Mon, 30 Nov 2026 08:00:00 GMT", "https://news.google.com/rss/articles/M?oc=5");
  const B = item("Płyty elewacyjne: nowe normy", "Builder", "Tue, 01 Dec 2026 05:00:00 GMT", "https://news.google.com/rss/articles/P?oc=5");
  const C = item("Elektrownie gazowe", "wnp.pl", "Tue, 01 Dec 2026 04:00:00 GMT", "https://news.google.com/rss/articles/G?oc=5");
  const urls = [];
  const fetchFn = async (url) => {
    urls.push(url);
    if (url.includes("elewac")) return rss(feed(B, A));
    if (url.includes("bran")) return rss("", 503);
    return rss(feed(A, C));
  };
  const r = await getIndustryNews(BRIEFING_NEWS_SECTION, BRIEFING_NEWS_QUERIES, BRIEFING_NEWS_KEYWORDS, 3, fetchFn, () => NOW);
  assert.equal(urls.length, BRIEFING_NEWS_QUERIES.length);
  assert.ok(urls.every((u) => u.includes("%20when%3A7d")));
  assert.ok(urls.some((u) => u.includes(encodeURIComponent('"płyty elewacyjne" OR "elewacje"'))));
  assert.deepEqual(r.wiadomosci.map((i) => i.tytul), ["Płyty elewacyjne: nowe normy", "Ceny materiałów budowlanych w listopadzie"]);
  assert.equal(r.przejrzane, 3);
  assert.equal(r.odrzucone, 1);
  assert.deepEqual(r.bledyZapytan, ['"branża budowlana"']);

  const down = await getIndustryNews(BRIEFING_NEWS_SECTION, BRIEFING_NEWS_QUERIES, BRIEFING_NEWS_KEYWORDS, 3, async () => rss("", 500), () => NOW);
  assert.match(down.blad, /żadne zapytanie/);
});

test("mniej niż 3 trafne: briefing mówi wprost, ile znalazł", () => {
  const two = { ...FULL, prasowka: { ...NEWS, wiadomosci: NEWS.wiadomosci.slice(0, 2), trafne: 2 } };
  assert.deepEqual(missingParts(two), ["Wiadomości: znaleziono tylko 2 trafne wiadomości z branży budowlanej z ostatnich 7 dni (zamiast 3)."]);
  assert.equal(newsCountLabel(1), "znaleziono tylko 1 trafną wiadomość");
  assert.equal(briefingStatus(two), "ok");
  const content = formatBriefing("Zdanie.", two);
  assert.match(content, /\nWiadomości z branży budowlanej\n1\. /);
  assert.match(content, /Filtr branżowy: przejrzano 4 wiadomości z 4 zapytań – 2 trafnych, 1 odrzuconych/);
});

test("treść na stronie: wiadomość = tytuł z linkiem, reszta jako tekst", () => {
  const content = formatBriefing("Podsumowanie.", FULL);
  const blocks = splitBriefingContent(content);
  const news = blocks.filter((b) => b.type === "news");
  assert.equal(news.length, 3);
  assert.deepEqual(news[0], {
    type: "news",
    nr: "1",
    title: "Najnowsza: chatboty dla sklepów",
    meta: "Business Insider Polska, 1 grudnia 2026",
    url: "https://news.google.com/rss/articles/C?oc=5",
  });
  assert.ok(blocks.filter((b) => b.type === "text").every((b) => !b.text.includes("https://")));
  // Zwykła numerowana linia bez adresu pod spodem zostaje tekstem.
  assert.deepEqual(splitBriefingContent("1. Krok bez linku\n2. Drugi"), [{ type: "text", text: "1. Krok bez linku\n2. Drugi" }]);
});

test("słowa wykluczające: zdarzenie z „elewacją” w tytule odpada, wiadomość branżowa zostaje", () => {
  const items = [
    n("Pożar samochodu w Nowym Targu. Ogień objął elewację budynku", "2026-12-01T06:00:00.000Z", "https://x/p"),
    n("Wypadek na budowie osiedla mieszkaniowego w Krakowie", "2026-12-01T05:50:00.000Z", "https://x/w"),
    n("Policja zatrzymała złodziei materiałów budowlanych", "2026-12-01T05:40:00.000Z", "https://x/k"),
    n("112 mieszkań przy Wiertniczej. Jeden blok ma już gotową elewację", "2026-12-01T05:00:00.000Z", "https://x/e"),
  ];
  const r = selectIndustryNews(items, BRIEFING_NEWS_KEYWORDS, 3, NOW, [], BRIEFING_NEWS_EXCLUDED_WORDS);
  assert.deepEqual(r.wiadomosci.map((i) => i.link), ["https://x/e"]);
  assert.deepEqual([r.przejrzane, r.trafne, r.odrzucone], [4, 1, 3]);
  // Bez listy słów wykluczających wszystkie cztery przeszłyby filtr słów kluczowych.
  assert.equal(selectIndustryNews(items, BRIEFING_NEWS_KEYWORDS, 5, NOW).trafne, 4);
});
