// Artykuły SEO: import listy, porównanie z blogiem, kontrola tekstu i zasady endpointów. Bez sieci.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { deflateRawSync } from "node:zlib";
import * as a from "../lib/articlesCore.ts";
import { mentionsOmittedBrand } from "../lib/omittedBrands.ts";
import { imageBlock, markdownToBlocks, markdownToHtml, parseMarkdown } from "../components/markdown.ts";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

/** Najmniejszy plik ZIP: wpisy i spis na końcu. */
function zip(files) {
  const parts = [];
  const central = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const n = Buffer.from(name);
    const body = deflateRawSync(Buffer.from(text));
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(n.length, 26);
    const head = Buffer.alloc(46);
    head.writeUInt32LE(0x02014b50, 0);
    head.writeUInt16LE(8, 10);
    head.writeUInt32LE(body.length, 20);
    head.writeUInt16LE(n.length, 28);
    head.writeUInt32LE(offset, 42);
    parts.push(local, n, body);
    central.push(head, n);
    offset += 30 + n.length + body.length;
  }
  const dir = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(offset, 16);
  const all = Buffer.concat([...parts, dir, end]);
  return all.buffer.slice(all.byteOffset, all.byteOffset + all.length);
}

test("Excel: znajduje arkusz z nagłówkiem, kolumny i status", async () => {
  const cell = (r, t) => `<c r="${r}" t="inlineStr"><is><t>${t}</t></is></c>`;
  const data = zip({
    "xl/worksheets/sheet1.xml": `<sheetData><row r="1">${cell("A1", "Opis planu")}</row></sheetData>`,
    "xl/worksheets/sheet2.xml":
      `<sheetData><row r="1">${cell("B1", "Tytuł H1")}${cell("C1", "Fraza główna")}${cell("D1", "Linkowanie wewn.")}${cell("E1", "Status")}${cell("F1", "Link")}</row>` +
      `<row r="2"><c r="B2" t="s"><v>0</v></c>${cell("C2", "płyta na podbitkę")}<c r="D2" s="1"/>${cell("E2", "Zrobione")}${cell("F2", "https://azzuragroup.com/x/")}</row></sheetData>`,
    "xl/sharedStrings.xml": "<sst><si><r><t>Płyta </t></r><r><t>&amp; podbitka</t></r></si></sst>",
  });
  const { tematy, zeStatusem } = a.topicsFromSheets(await a.readXlsx(data));
  assert.equal(zeStatusem, true);
  assert.deepEqual(tematy, [{ tytul: "Płyta & podbitka", fraza: "płyta na podbitkę", frazy: "", grupa: "", status: "gotowe", link: "https://azzuragroup.com/x/", uwagi: "", priorytet: "średni", miesiac: "" }]);
  await assert.rejects(a.readXlsx(new ArrayBuffer(40)));
});

test("wklejona lista: numeracja, powtórki i tabela z Excela", () => {
  const list = a.topicsFromRows(a.rowsFromText("1. Jaki poliwęglan na taras?\n- Czym obłożyć cokół\nCzym obłożyć cokół\n\n"));
  assert.deepEqual(list.tematy.map((t) => t.tytul), ["Jaki poliwęglan na taras?", "Czym obłożyć cokół"]);
  assert.equal(list.zeStatusem, false);
  const table = a.topicsFromRows(a.rowsFromText('Temat\tFraza\n"Dwie\nlinie"\tfraza\n'));
  assert.equal(table.tematy[0].tytul, "Dwie linie");
  assert.equal(table.tematy[0].fraza, "fraza");
  const csv = a.topicsFromRows(a.rowsFromText("Temat;Status;Link\nHPL;w trakcie;javascript:alert(1)"));
  assert.equal(csv.tematy[0].status, "w trakcie");
  assert.equal(csv.tematy[0].link, "");
});

test("podobne wpisy: tylko polskie adresy, a trafny wpis jest pierwszy", () => {
  const post = (path, rendered) => ({ link: `https://azzuragroup.com${path}`, title: { rendered } });
  const posts = a.postsFromWordPress([
    post("/baza-wiedzy/szklarnia-z-poliweglanu/", "Szklarnia z poliwęglanu &#8211; jaki wybrać?"),
    post("/baza-wiedzy/czarna-elewacja/", "Czarna elewacja drewniana"),
    post("/en/baza-wiedzy/greenhouse/", "Greenhouse"),
    { link: "https://zle.pl/baza-wiedzy/x/", title: { rendered: "Obcy" } },
  ]);
  assert.deepEqual(posts.map((p) => p.nazwa), ["Szklarnia z poliwęglanu – jaki wybrać?", "Czarna elewacja drewniana"]);
  assert.match(a.similarPosts("Szklarnia z poliwęglanu – jaki wybrać?", posts)[0].url, /szklarnia/);
  assert.deepEqual(a.similarPosts("Sufit akustyczny w biurze", posts), []);
  assert.deepEqual(a.postsFromWordPress({ code: "błąd" }), []);
});

const topic = (tytul, grupa, more = {}) => ({ tytul, fraza: "", grupa, status: "do zrobienia", link: "", uwagi: "", priorytet: "średni", miesiac: "", ...more });

test("cztery tematy: ważne najpierw, różne grupy, bez gotowych, zaplanowanych i tekstów na portale", () => {
  const list = [
    topic("Montaż płyty na ścianie", "BoardeX", { priorytet: "wysoki" }),
    topic("Płyta pod tynk", "BoardeX", { priorytet: "wysoki" }),
    topic("Zadaszenie tarasu", "Poliwęglan"),
    topic("Sufit w biurze", "Akustyka"),
    topic("Panele w łazience", "ADO", { priorytet: "niski" }),
    topic("Zrobione", "X", { status: "gotowe", priorytet: "wysoki" }),
    topic("Na inny miesiąc", "X", { miesiac: "2027-01", priorytet: "wysoki" }),
    topic("Tekst (portal budowlany)", "X", { priorytet: "wysoki" }),
    topic("Czarna elewacja drewniana", "X", { priorytet: "wysoki" }),
  ];
  const posts = [{ url: "https://azzuragroup.com/baza-wiedzy/a/", nazwa: "Czarna elewacja drewniana" }];
  assert.deepEqual(a.pickTopics(list, posts, 4).map((t) => t.tytul), ["Montaż płyty na ścianie", "Zadaszenie tarasu", "Sufit w biurze", "Płyta pod tynk"]);
  assert.equal(a.pickTopics(list, posts, 1, ["BoardeX"])[0].grupa, "Poliwęglan");
  assert.equal(a.monthToPlan(new Date(2026, 11, 29)), "2027-01");
  assert.equal(a.monthToPlan(new Date(2026, 11, 5)), "2026-12");
});

test("kwoty i obce linki nie przechodzą, a słowo „cena” i Eurokod tak", () => {
  for (const t of ["od 120 zł za m²", "kosztuje 45 EUR", "2,5 tys. zł"]) assert.ok(a.hasAmount(t), t);
  for (const t of ["Od czego zależy cena?", "PN-EN 1995 Eurokod 5", "płyta 12 mm"]) assert.ok(!a.hasAmount(t), t);
  const ok = "https://azzuragroup.com/zapytanie/";
  assert.equal(a.keepKnownLinks(`[wycena](${ok}) i [inne](https://zle.pl/a) oraz https://zle.pl/b`, [ok]), `[wycena](${ok}) i inne oraz `);
});

test("liczby spoza danych produktu są do sprawdzenia", () => {
  assert.deepEqual(a.numbersToCheck("Płyta 12,5 mm waży 9 kg, szczelina 30 mm.", '"12.5 mm", "9 kg"'), ["30 mm"]);
});

test("sprawdzenie SEO rozumie odmianę frazy", () => {
  const plan = { h1: "Płyta na podbitkę dachową – jaką wybrać?", metaTytul: "Płyta na podbitkę | Azzura", metaOpis: "x".repeat(140), slug: "x", wstep: "Płytę na podbitkę dobierz do wilgoci.", sekcje: [], pytania: [], alty: [], braki: [] };
  const tekst = "## Jakie płyty na podbitki?\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n[p](https://azzuragroup.com/produkty/fibrex/)";
  const checks = a.seoChecks({ fraza: "płyta na podbitkę", plan, tekst });
  const bad = checks.filter((c) => !c.ok).map((c) => c.text);
  assert.deepEqual(bad.map((t) => t.split(":")[0]), ["Link do innego artykułu", "Link do zapytania o wycenę", "Długość"]);
});

test("tabela Markdown: podgląd i HTML bez wstrzykiwania", () => {
  const [t] = parseMarkdown("| Grubość | Uwagi |\n|:--|--:|\n| 10 mm | <b>x</b> |");
  assert.equal(t.type, "table");
  assert.equal(t.rows.length, 1);
  const html = markdownToHtml("## A & B\n\n| a |\n|---|\n| <script> |\n\n[x](javascript:alert(1)) **b**");
  assert.match(html, /<h2>A &amp; B<\/h2>/);
  assert.match(html, /<td>&lt;script&gt;<\/td>/);
  assert.doesNotMatch(html, /<a |<script>/);
});

test("dwie części obejmują wszystkie sekcje, a prompt zakazuje cen i zgadywania", () => {
  const sekcje = [1, 2, 3, 4, 5].map((n) => ({ h2: `S${n}`, co: "" }));
  assert.deepEqual(a.splitSections({ sekcje }).flat(), ["S1", "S2", "S3", "S4", "S5"]);
  // Układy z ostatnich szkiców trafiają do prośby, żeby następny był inny.
  const old = ["błędy", "dobór"].map((uklad) => ({ fraza: "", frazy: "", tekst: "", plan: { uklad, h1: uklad, sekcje: [{ h2: "S" }] }, grafiki: { schematy: [{ rodzaj: "karty" }] } }));
  assert.deepEqual(a.recentIdeas(old), { uklady: ["błędy", "dobór"], srodtytuly: ["błędy", "S", "dobór", "S"], schematy: ["karty"] });
  assert.match(a.ARTICLE_PROMPT, /Nigdy nie podawaj cen/);
  assert.match(a.ARTICLE_PROMPT, /\[do potwierdzenia/);
  assert.doesNotMatch(a.ARTICLE_PROMPT, /!/);
});

test("endpointy: najpierw sesja, potem limit, a tematy tylko klientem osoby", () => {
  const write = read("app/api/artykuly/route.ts");
  const order = ["getCurrentUser()", "status: 401", "checkRateLimit(", "safeParse(", "findBlockedPhrase(", "writeArticle(body"].map((s) => write.indexOf(s, write.indexOf("export async function")));
  assert.deepEqual(order, [...order].sort((x, y) => x - y));
  assert.ok(order.every((i) => i > 0));
  const site = read("app/api/artykuly/wordpress/route.ts");
  assert.ok(site.indexOf("status: 401") < site.indexOf("isAdminEmail(user.email)"));
  for (const m of ["GET", "POST"]) assert.match(site, new RegExp(`function ${m}\\([^)]*\\) \\{\\s+(return|const no =) \\(?await denied\\(\\)`));
  assert.match(read("app/api/artykuly/zdjecia/route.ts"), /const allowed = isAdminEmail\(user\.email\)/);
  const topics = read("app/api/artykuly/tematy/route.ts");
  assert.equal(topics.match(/if \(!\(await getCurrentUser\(\)\)\) return unauthorized\(\);/g).length, 4);
  assert.doesNotMatch(topics, /getSupabase\(|user_id:/);
  assert.match(read("app/artykuly/page.tsx"), /redirect\(loginPath\("\/artykuly"\)\)/);
  assert.match(read("baza.sql"), /create policy "tylko wlasne tematy" on public\.article_topics\s+for all to authenticated\s+using \(\(select auth\.uid\(\)\) = user_id\)\s+with check/);
});

test("WordPress: tylko wpisy, media i pola SEO, a dane logowania ze zmiennych serwera", () => {
  const src = read("lib/wordpress.ts");
  const re = new RegExp(src.match(/const PATHS = \/(.+)\/;/)[1]);
  for (const ok of ["/wp/v2/posts", "/wp/v2/posts/12?context=edit&_fields=id,status", "/wp/v2/media/7", "/rankmath/v1/updateMeta"]) assert.ok(re.test(ok), ok);
  for (const no of ["/wp/v2/users", "/wp/v2/users/me", "/wp/v2/pages/3", "/wp/v2/settings", "/wp/v2/plugins", "/wp/v2/posts/../users"]) assert.ok(!re.test(no), no);
  assert.match(src, /import "server-only"/);
  assert.match(src, /redirect: "error"/);
  assert.doesNotMatch(src, /DELETE/);
});

test("bloki WordPressa mają zapis jak obecne wpisy", () => {
  const out = markdownToBlocks("## Tytuł\n\nAkapit **x**.\n\n- a\n- b\n\n### Pytanie\n\n| A |\n|---|\n| 1 |");
  assert.match(out, /<!-- wp:heading -->\n<h2 class="wp-block-heading">Tytuł<\/h2>\n<!-- \/wp:heading -->/);
  assert.match(out, /<!-- wp:heading \{"level":3\} -->/);
  assert.match(out, /<ul class="wp-block-list"><!-- wp:list-item -->\n<li>a<\/li>/);
  assert.match(out, /<figure class="wp-block-table"><table class="has-fixed-layout"><thead><tr><th>A<\/th>/);
  assert.match(imageBlock(5, "https://azzuragroup.com/a.webp", 'Płyta "x"'), /alt="Płyta &quot;x&quot;" class="wp-image-5"/);
});

test("grafiki: miejsce w tekście, liczby tylko z artykułu, warunki publikacji", () => {
  const tekst = "## Dobór\n\nPłyta 10 mm.\n\n## Taras – najczęstsze pytania\n\n### Czy?\n\nTak.";
  assert.deepEqual(a.headingsForGraphics(tekst), ["Dobór"]);
  assert.equal(a.sections(tekst)[1].tresc, "### Czy?\n\nTak.");
  const d = (duzy, nazwa) => ({ rodzaj: "karty", tytul: "Dobór", podtytul: "", h2: "Dobór", alt: "x", karty: [{ duzy, nazwa, opis: "" }, { duzy: "", nazwa: "b", opis: "" }] });
  assert.ok(a.diagramMatchesText(d("10 mm", "Lekka"), tekst));
  assert.ok(!a.diagramMatchesText(d("16 mm", "Gruba"), tekst));
  const plan = { wstep: "Wstęp.", h1: "" };
  assert.deepEqual(a.publishProblems({ plan, tekst, grafiki: { zdjecia: [{ plik: "p", alt: "Płyta", h2: "" }], schematy: [d("", "a")] } }), []);
  assert.equal(a.publishProblems({ plan, tekst: `${tekst} [do potwierdzenia: x]` }).length, 2);
  assert.equal(a.photoFolder("masaf-poliweglan-lity"), "Poliwęglan");
  assert.equal(a.photoFolder("tromer-crea"), null);
  const names = Array.from({ length: 30 }, (_, i) => String(i));
  const seen = new Set([0, 1, 2].flatMap((p) => a.pickPhotos(names, 12, p)));
  assert.equal(seen.size, 30);
  assert.equal(a.slugify("Płyta łączona – 10 mm!"), "plyta-laczona-10-mm");
});

test("autorzy wpisów: Dagmara dopiero od 15 stycznia 2027, dzień liczony w polskim czasie", () => {
  const keys = (iso) => a.authorsOn(a.polishDay(new Date(iso))).map((x) => x.klucz);
  assert.deepEqual(keys("2026-12-29T12:00:00Z"), ["emil", "tomek", "walentyna"]);
  assert.deepEqual(keys("2027-01-14T22:59:00Z"), ["emil", "tomek", "walentyna"]);
  assert.ok(keys("2027-01-14T23:01:00Z").includes("dagmara"));
  assert.match(read("app/api/artykuly/wordpress/route.ts"), /ready\.some\(\(a\) => a\.klucz === autor\)/);
  const all = ["emil", "tomek", "walentyna"];
  assert.equal(a.suggestAuthor(all, ["emil", "tomek"], "x"), "walentyna");
  assert.equal(a.suggestAuthor(all, [], "ten-sam"), a.suggestAuthor(all, [], "ten-sam"));
  const drawn = ["plyta-hpl", "sklejka-szalunkowa", "panele-spc", "taras-z-drewna", "elewacja", "sufit", "poliweglan-lity", "boardex"].map((s) => a.suggestAuthor(all, [], s));
  assert.equal(new Set(drawn).size, 3);
  assert.equal(a.suggestAuthor([], [], "x"), undefined);
});

test("plan z Excela zachowuje wszystkie pola tematu", () => {
  const head = "ID\tFilar\tKlaster\tTyp treści\tTytuł roboczy (H1)\tFraza główna\tFrazy poboczne / LSI\tIntencja\tLejek\tGrupa docelowa\tCel artykułu\tDł. (słowa)\tLinkowanie wewnętrzne\tCel linkowania / linki zewn.\tCTA\tElementy dodatkowe\tPriorytet\tStatus\tWłaściciel\tUwagi";
  const row = "B01\tBOARDEX\tPoszycie\tPoradnik\tMontaż płyty\tmontaż płyty\tjak montować\tInformacyjna\tTOFU\tWykonawcy\tWsparcie\t1500-2000\t→ B01\t—\tZamów próbkę\tTabela\tWysoki\tDo zrobienia\t\tuwaga";
  const [t] = a.topicsFromRows(a.rowsFromText(`${head}\n${row}`)).tematy;
  assert.equal(t.grupa, "BOARDEX");
  assert.equal(t.fraza, "montaż płyty");
  assert.equal(t.uwagi, "uwaga");
  assert.deepEqual(t.szczegoly, { klaster: "Poszycie", typ: "Poradnik", intencja: "Informacyjna", lejek: "TOFU", odbiorcy: "Wykonawcy", cel: "Wsparcie", slowa: "1500-2000", linkowanie: "→ B01", cta: "Zamów próbkę", elementy: "Tabela" });
  assert.equal(a.topicsFromRows(a.rowsFromText("Temat\tFraza\nHPL\thpl")).tematy[0].szczegoly, undefined);
});

test("długość z planu i wskazówki trafiają do pisania", () => {
  assert.deepEqual(a.partLength("1500-2000"), [750, 1000]);
  assert.deepEqual(a.partLength("900–1300"), [450, 650]);
  assert.deepEqual(a.partLength(""), [700, 950]);
  assert.deepEqual(a.partLength("5000-9000"), [1200, 1300]);
  assert.match(a.partTask(true, ["x"], [450, 650]), /450–650 słów/);
  const g = a.guidelines({ typ: "Poradnik", cta: "Zapytaj o wycenę (transport w cenie) → /zapytanie/" });
  assert.equal(g, "Typ treści: Poradnik\nCTA: Zapytaj o wycenę → /zapytanie/");
});

test("propozycje: bez powtórek z bloga i listy, frazy tylko z Google", () => {
  const p = (tytul, fraza) => ({ tytul, fraza });
  const found = [p("Panele akustyczne do biura: co wybrać", "panele akustyczne do biura"), p("Jaki poliwęglan na zadaszenie tarasu", "poliwęglan na taras"), p("Sklejka na podłogę garażu", "sklejka na podłogę"), p("Podłoga winylowa w kuchni i salonie", "wymyślona fraza"), p("Panele akustyczne do biura, co wybrać", "panele akustyczne do biura")];
  const blog = [{ url: "https://x", nazwa: "Jaki poliwęglan na zadaszenie tarasu?" }];
  const google = ["Panele akustyczne do biura", "poliwęglan na taras", "sklejka na podłogę"];
  assert.deepEqual(a.freshProposals(found, blog, ["Sklejka na podłogę garażu"], google).map((x) => x.fraza), ["panele akustyczne do biura"]);
  assert.equal(a.freshProposals(found, blog, [], null).length, 3);
  assert.notDeepEqual(a.seedsFor("2027-01"), a.seedsFor("2027-02"));
  assert.equal(a.pickTopics([{ ...found[0], frazy: "", grupa: "", status: "propozycja", link: "", uwagi: "", priorytet: "wysoki", miesiac: "" }], [], 4).length, 0);
});

test("endpoint propozycji: sesja, limit, dopiero potem baza i model", () => {
  const src = read("app/api/artykuly/propozycje/route.ts");
  const order = ["getCurrentUser()", "checkRateLimit(user", "safeParse(", "getUserDb()", "proposeTopics(clean"].map((x) => src.indexOf(x, src.indexOf("export async function POST")));
  assert.ok(order.every((v, i) => v > 0 && (i === 0 || v > order[i - 1])));
  assert.doesNotMatch(src, /getSupabase\(/);
});

test("pominięta marka: każda odmiana, bez zwykłych słów, sprawdzana wszędzie", () => {
  // Nazwy nie wpisujemy, bo repozytorium jest publiczne: litery składamy z kodów.
  const n = String.fromCharCode(115, 117, 112, 114, 101, 109);
  for (const t of [`${n}a`, `${n}a EKO`.toUpperCase(), `${n}a eco`, `płytę ${n}ę`, `o ${n}ie`, `https://x.pl/${n}a-eko/`, `${n}aEko`, `${n.slice(0, 3)}\u00ad${n.slice(3)}a`]) assert.ok(mentionsOmittedBrand(t));
  for (const t of [`${n}acja`, `${n}um`, "płyta BoardeX", ""]) assert.ok(!mentionsOmittedBrand(t));
  for (const p of ["lib/articles.ts", "lib/outputGuard.ts", "lib/agent.ts", "lib/emailTriage.ts", "lib/missions.ts", "lib/briefing.ts", "lib/webhook.ts", "app/api/artykuly/route.ts", "app/api/artykuly/propozycje/route.ts", "app/api/artykuly/wordpress/route.ts"]) assert.match(read(p), /mentionsOmittedBrand\(/, p);
  for (const p of ["lib/omittedBrands.ts", "lib/articlesCore.ts", "tests/articles.test.mjs", "AGENTS.md", "README.md"]) assert.ok(!read(p).toLowerCase().includes(n), p);
});

test("pliki: w artykułach tylko z Materiałów, w poście także wybrane przez osobę, nigdy cały folder", () => {
  for (const f of ["ArticleMedia", "ContentPlan", "DraftPreview"]) assert.doesNotMatch(read(`components/${f}.tsx`), /type="file"|dataTransfer\.files/, f);
  for (const f of ["ArticleMedia", "ReelEditor", "ContentPlan", "DraftPreview"]) assert.doesNotMatch(read(`components/${f}.tsx`), /webkitdirectory/, f);
  assert.match(read("app/api/planer/folder/plik/route.ts"), /wanted !== "rolka" && wanted !== "grafika" && wanted !== "dodane"\) return fail\([^\n]+403\)/);
  assert.match(read("app/api/planer/folder/plik/adres/route.ts"), /rodzaj: z\.enum\(\["rolka", "grafika", "dodane"\]\)/);
  const folder = read("lib/planFolder.ts");
  // Każdy odczyt treści pliku przechodzi przez sprawdzenie położenia.
  for (const m of (folder + read("lib/planSync.ts")).matchAll(/(?:readFile|sharp)\((?!statePath)([^)]*)/g)) assert.match(m[1], /^await onlyStudio/, m[0]);
});

test("automat dodaje tylko szkic: nigdy nie publikuje i nie zastępuje szkicu z WordPressa", () => {
  const page = read("components/Articles.tsx");
  assert.match(page, /if \(autoDraft && autor && !draft\.wordpress\?\.id\) \{\s+setStep\(null\);\s+await deliver\(draft, form\.id, autor, false\)/);
  assert.match(page, /sendToSite\(autor, r\.article, false,/);
  assert.equal(page.match(/publish\(true\)/g).length, 1);
});

test("zdjęcia dobierane do treści z całego folderu, najpierw najlepiej pasujące", () => {
  const names = ["Materiały/Dragonwood/Kolory/Oak/a.jpg", "Materiały/Dragonwood/Realizacje/Spruce Black/b.jpg", "Materiały/Dragonwood/Pozostałe/c.jpg", "Materiały/Wybrane do postów/dragonwood-taras.jpg", "Materiały/Wybrane do postów/budowa-boardex-okna.jpg", "Materiały/Azzura Fun/d.jpg", "Materiały/BoardeX/e.jpg"];
  const r = a.rankPhotos(names, ["Dragonwood"], "Czarna elewacja ze świerku");
  assert.equal(r[0], "Materiały/Dragonwood/Realizacje/Spruce Black/b.jpg");
  assert.deepEqual(r.filter((n) => /Fun|BoardeX|boardex/.test(n)), []);
  assert.ok(r.includes("Materiały/Wybrane do postów/dragonwood-taras.jpg"));
  // Zdjęcie innego produktu nie wchodzi tylko dlatego, że w nazwie ma „taras”.
  assert.deepEqual(a.rankPhotos(["Materiały/Wybrane do postów/antracyt-taras.jpg", "Materiały/Poliwęglan/x.jpg"], ["Poliwęglan"], "Poliwęglan na zadaszenie tarasu"), ["Materiały/Poliwęglan/x.jpg"]);
  // Zdjęcie Fibrexu nie trafia do artykułu o HPL, choć oba to „płyty”.
  assert.deepEqual(a.rankPhotos(["Materiały/Wybrane do postów/fibrex-plyty.jpg", "Materiały/Fibrex/a.jpg", "Materiały/Płyty HPL/x.jpg"], ["Płyty HPL"], "Płyta HPL na ścianę"), ["Materiały/Płyty HPL/x.jpg"]);
  assert.ok(a.isWoodTopic("Elewacja drewniana wentylowana") && !a.isWoodTopic("Elewacja wentylowana z płyt") && !a.isWoodTopic("Zadaszenie tarasu z poliwęglanu"));
  const many = Array.from({ length: 90 }, (_, i) => `z${i}`);
  const [p0, p1] = [a.choosePhotos(many, 0), a.choosePhotos(many, 1)];
  assert.equal(p0.length, a.PHOTO_CHOICE);
  assert.deepEqual(p0.slice(0, 12), many.slice(0, 12));
  assert.equal(p1.filter((n) => p0.includes(n)).length, 0);
  assert.deepEqual(a.choosePhotos(["x", "y"], 0), ["x", "y"]);
});

test("gdzie kupić: instrukcje odsyłają do telefonu", () => {
  for (const f of ["lib/prompt.ts", "lib/articlesCore.ts"]) assert.match(read(f), /na razie informujemy o tym tylko przez telefon/, f);
  // Numer telefonu to nie parametr produktu.
  assert.deepEqual(a.numbersToCheck("Zadzwoń: +48 572 341 549.", ""), []);
});

test("plansze: rysunek tylko z pasującymi danymi, inaczej zwykłe karty", () => {
  const d = (rodzaj, ...duze) => a.fitDiagram({ rodzaj, tytul: "", podtytul: "", h2: "", alt: "", karty: duze.map((duzy) => ({ duzy, nazwa: "n", opis: "" })) }).rodzaj;
  assert.equal(d("wykres", "8 mm", "16 mm"), "wykres");
  assert.equal(d("wykres", "6–8 mm", "16 mm"), "karty");
  assert.equal(d("wykres", "8 mm", "16 kg"), "karty");
  assert.equal(d("tak-nie", "Tak", "nie"), "tak-nie");
  assert.equal(d("tak-nie", "tak", "może"), "karty");
  assert.equal(d("dom", "dach", "cokół"), "dom");
  assert.equal(d("dom", "dach", "dach"), "karty");
  assert.equal(d("dom", "dach", "piwnica"), "karty");
  // Każdy rodzaj jest opisany w instrukcji doboru.
  for (const k of a.DIAGRAM_KINDS) assert.match(a.GRAPHICS_PROMPT, new RegExp(`  ${k} – `));
});

test("układ grafik: pomyłka modelu nie zabiera grafiki, a brak jest nazwany", () => {
  const tekst = ["A – jeden.", "B", "C", "D"].map((h) => `## ${h}\n\nPłyta 10 mm.`).join("\n\n");
  const d = (rodzaj, h2, duzy = "", tytul = "Tytuł") => ({ rodzaj, tytul, podtytul: "", h2, alt: "x", karty: [{ duzy, nazwa: "n", opis: "" }, { duzy: "", nazwa: "m", opis: "" }] });
  const run = (out, ok = () => true) => a.arrangeGraphics({ okladka: 0, okladkaAlt: "", zdjecia: [], schematy: [], ...out }, { pliki: ["p1", "p2"], tekst, ok });
  // Brak grafiki głównej: zostaje nią pierwsze zdjęcie. Śródtytuł różni się tylko znakami.
  assert.deepEqual(run({ zdjecia: [{ nr: 2, h2: "a - jeden", alt: "opis" }, { nr: 9, h2: "B", alt: "" }] }).zdjecia, [{ plik: "p2", h2: "", alt: "opis" }]);
  // Dwa razy „karty” i plansza pod zdjęciem: wchodzą, gdy inaczej byłoby za mało.
  const r = run({ okladka: 1, zdjecia: [{ nr: 2, h2: "C", alt: "" }], schematy: [d("karty", "A – jeden."), d("karty", "B"), d("kroki", "C"), d("lista", "D", "99 mm")] });
  assert.deepEqual(r.schematy.map((s) => s.h2), ["A – jeden.", "B", "C"]);
  assert.equal(run({ schematy: [d("karty", "A – jeden."), d("lista", "B")] }, (s) => s.rodzaj !== "lista").schematy.length, 1);
  assert.ok(a.diagramMatchesText(d("karty", "B", "", "2 błędy przy montażu"), tekst));
  assert.ok(!a.diagramMatchesText(d("karty", "B", "", "2 mm luzu"), tekst));
  assert.equal(a.missingGraphics({ zdjecia: [{}], schematy: [{}, {}, {}] }), "");
  assert.match(a.missingGraphics({ zdjecia: [], schematy: [{}] }, "Powód."), /^Powód\. Plansze: 1 zamiast 3/);
  assert.equal(a.photoKey("Materiały/Dragonwood/Kolory/Oak/a.jpg"), a.photoKey("Materiały/Dragonwood/A.jpg"));
  assert.notEqual(a.photoKey("Materiały/Fibrex/a.jpg"), a.photoKey("Materiały/BoardeX/a.jpg"));
});

test("produkty do panelu bocznego: tylko te, do których linkuje artykuł", () => {
  const p = [{ link: "https://azzuragroup.com/produkty/fibrex/" }, { link: "https://azzuragroup.com/produkty/plyty-hpl/" }];
  assert.deepEqual(a.linkedProducts("O [płytach HPL](https://azzuragroup.com/produkty/plyty-hpl/) na ścianę", p), [p[1]]);
});
