// Testy porannego briefingu: prasówka RSS, sprawdzanie podsumowania, treść i sekret automatu. Bez sieci.
import assert from "node:assert/strict";
import { test } from "node:test";
import { getNews, latestNews, newsFeedUrl, parseNewsRss } from "../lib/news.ts";
import { BRIEFING_NEWS_TOPIC, briefingStatus, buildBriefingPrompt, checkSummary, formatBriefing, formatBriefingError, hasAnyData, missingParts, parseSimulatedOutages, simulatedOutageMessage } from "../lib/briefingCore.ts";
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
const NEWS = { temat: BRIEFING_NEWS_TOPIC, wiadomosci: latestNews(parseNewsRss(RSS), 3, NOW), zrodlo: "Google News (RSS)", pobrano: "" };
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
  assert.match(missing[1], /brak wiadomości na temat/);
  assert.match(buildBriefingPrompt(partial), /Brakuje:/);
  const content = formatBriefing("Zdanie.", partial);
  assert.match(content, /Czego brakuje:/);
  assert.doesNotMatch(content, /\nWiadomości: sztuczna/);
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
