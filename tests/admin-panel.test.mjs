// Panel administratora: liczby z 7 albo 30 dni, koszt (szacunek / brak danych), tabela kont, blokada. Bez bazy.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  banDecision,
  banRequestSchema,
  buildDashboard,
  buildUserRows,
  filterAndSort,
  isBanned,
  lastDayKeys,
  parsePeriod,
  parseUsersQuery,
  periodLabel,
  plural,
  PRODUCTS_COUNTED_SINCE,
  warsawDateKey,
} from "../lib/adminStatsCore.ts";
import { produktPoSlugu } from "../lib/catalogData.ts";
import { estimateCost, MODEL_PRICES } from "../lib/modelPrices.ts";
import { adminEmails } from "../lib/admin.ts";

const NOW = new Date("2026-12-08T10:00:00Z");
const KEYS = lastDayKeys(NOW);

test("7 dni w czasie polskim, od najstarszego do dziś", () => {
  assert.deepEqual(KEYS, ["2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06", "2026-12-07", "2026-12-08"]);
  // 23:30 UTC 7 grudnia to już 8 grudnia w Polsce.
  assert.equal(warsawDateKey("2026-12-07T23:30:00Z"), "2026-12-08");
  // Przejście przez zmianę czasu (koniec października) nie gubi ani nie dubluje dnia.
  assert.deepEqual(lastDayKeys(new Date("2026-10-26T06:00:00Z"), 3), ["2026-10-24", "2026-10-25", "2026-10-26"]);
  assert.equal(periodLabel(KEYS), "2–8 grudnia 2026");
  assert.equal(periodLabel(["2026-11-28", "2026-12-04"]), "28 listopada – 4 grudnia 2026");
});

const u = (created_at, user_id, model, input, output) => ({ created_at, user_id, model, input_tokens: input, output_tokens: output });

test("cztery metryki: dzień bez danych to zero, poza okresem nie liczymy", () => {
  const usage = [
    u("2026-12-08T08:00:00Z", "a", "google/gemini-3.8-flash", 1000, 200),
    u("2026-12-08T09:00:00Z", "a", "google/gemini-3.8-flash", 500, 100),
    u("2026-12-08T09:30:00Z", "b", "google/gemini-3.8-flash", 0, 0),
    u("2026-12-05T12:00:00Z", "c", "nieznany/model", 300, 300),
    u("2026-11-20T12:00:00Z", "z", "google/gemini-3.8-flash", 9999, 9999),
  ];
  const conv = [
    { created_at: "2026-12-08T08:00:00Z", user_id: "a" },
    { created_at: "2026-12-03T08:00:00Z", user_id: "b" },
    { created_at: "2026-11-01T08:00:00Z", user_id: "b" },
  ];
  const d = buildDashboard(KEYS, usage, conv, estimateCost);
  assert.equal(d.days.length, 7);
  assert.deepEqual(d.days.map((x) => x.users), [0, 0, 0, 1, 0, 0, 2]);
  assert.deepEqual(d.days.map((x) => x.conversations), [0, 1, 0, 0, 0, 0, 1]);
  assert.equal(d.days[2].tokens, 0); // 4 grudnia – brak danych, zero
  assert.equal(d.totals.users, 3);
  assert.equal(d.totals.conversations, 2);
  assert.equal(d.totals.tokens, 1000 + 200 + 500 + 100 + 600);
  // Koszt: tylko wywołania z ceną; model spoza cennika pominięty i policzony osobno.
  const expected = ((1500 * 0.825) + (300 * 4.125)) / 1_000_000;
  assert.ok(Math.abs(d.totals.cost - expected) < 1e-12);
  assert.equal(d.totals.unpriced, 1);
  assert.equal(d.days[3].unpriced, 1);
});

test("pytania o produkty: wiersz z produktem to jedno pytanie, produkt raz na pytanie, najwyżej 5 na liście", () => {
  const p = (created_at, catalog_products, user_id = "a") => ({ ...u(created_at, user_id, "google/gemini-3.8-flash", 100, 10), catalog_products });
  const usage = [
    p("2026-12-08T08:00:00Z", ["plyta-boardex"]),
    p("2026-12-08T09:00:00Z", ["plyta-boardex", "fibrex", "plyta-boardex"]), // powtórka w jednym pytaniu liczy się raz
    p("2026-12-07T09:00:00Z", ["tromer-mood"], "b"),
    p("2026-12-06T09:00:00Z", ["dragonwood", "plyta-betopan", "handycoat-flex", "sklejka-hexa"], "c"),
    p("2026-12-06T10:00:00Z", []), // pytanie ogólne – bez produktów
    p("2026-12-06T11:00:00Z", null), // inne miejsce z modelem (triage, misje)
    { ...u("2026-12-05T11:00:00Z", "d", "google/gemini-3.8-flash", 50, 5) }, // wiersz bez kolumny
    p("2026-11-20T12:00:00Z", ["masaf-plyta-petg"]), // poza okresem
  ];
  const d = buildDashboard(KEYS, usage, [], estimateCost);
  assert.equal(d.products.questions, 4);
  assert.deepEqual(d.products.top, [
    { slug: "plyta-boardex", questions: 2 },
    { slug: "dragonwood", questions: 1 },
    { slug: "fibrex", questions: 1 },
    { slug: "handycoat-flex", questions: 1 },
    { slug: "plyta-betopan", questions: 1 },
  ]);
  for (const t of d.products.top) assert.ok(produktPoSlugu(t.slug), t.slug);

  // Cztery główne liczby są takie same jak bez kolumny z produktami.
  const without = buildDashboard(KEYS, usage.map(({ catalog_products, ...rest }) => rest), [], estimateCost);
  assert.deepEqual(d.totals, without.totals);
  assert.deepEqual(d.days, without.days);
  assert.deepEqual(without.products, { questions: 0, top: [] });
  assert.match(PRODUCTS_COUNTED_SINCE, /^\d{4}-\d{2}-\d{2}$/);
});

test("koszt: „brak danych”, gdy żadne wywołanie z tokenami nie ma ceny; zero tylko bez zużycia", () => {
  const onlyUnknown = buildDashboard(KEYS, [u("2026-12-08T08:00:00Z", "a", "a, b", 100, 100)], [], estimateCost);
  assert.equal(onlyUnknown.totals.cost, null);
  const nothing = buildDashboard(KEYS, [], [], estimateCost);
  assert.equal(nothing.totals.cost, 0);
  assert.equal(estimateCost("google/gemini-3.8-flash", 0, 0), 0);
  assert.equal(estimateCost(null, 10, 10), null);
  // Wiersz z dwoma modelami (baza wiedzy + odpowiedź): cena droższego, czyli górna granica.
  assert.equal(estimateCost("openai/text-embedding-3-small, google/gemini-3.8-flash", 1_000_000, 1_000_000), 0.825 + 4.125);
  assert.equal(estimateCost("openai/text-embedding-3-small", 1_000_000, 0), 0.02);
  // Choć jeden model spoza cennika: brak ceny, nie zero.
  assert.equal(estimateCost("google/gemini-3.8-flash, nieznany/model", 10, 10), null);
  assert.equal(estimateCost(" , ", 10, 10), null);
  assert.ok(Object.values(MODEL_PRICES).every((p) => p.input >= 0 && p.output >= 0));
});

test("okres: tylko ?okres=30 daje 30 dni, każda inna wartość to 7", () => {
  assert.equal(parsePeriod("30"), 30);
  assert.equal(parsePeriod("7"), 7);
  assert.equal(parsePeriod(undefined), 7);
  assert.equal(parsePeriod(""), 7);
  assert.equal(parsePeriod("31"), 7);
  assert.equal(parsePeriod(" 30"), 7);
  assert.equal(parsePeriod(["30", "7"]), 7);
});

test("30 dni: kafelki i dni liczone z tego samego okresu, tokeny osobno wejście i wyjście", () => {
  const keys = lastDayKeys(NOW, 30);
  assert.equal(keys.length, 30);
  assert.equal(keys[0], "2026-11-09");
  assert.equal(keys.at(-1), "2026-12-08");
  const usage = [
    u("2026-12-08T08:00:00Z", "a", "google/gemini-3.8-flash", 1000, 200),
    u("2026-11-20T12:00:00Z", "z", "google/gemini-3.8-flash", 400, 40),
    u("2026-11-08T12:00:00Z", "y", "google/gemini-3.8-flash", 7777, 7777), // dzień przed okresem
    u("2026-11-25T12:00:00Z", "c", null, 50, 5), // bez ceny
  ];
  const d = buildDashboard(keys, usage, [{ created_at: "2026-11-10T08:00:00Z", user_id: "a" }], estimateCost);
  assert.equal(d.days.length, 30);
  assert.equal(d.totals.users, 3);
  assert.equal(d.totals.conversations, 1);
  assert.equal(d.totals.inputTokens, 1000 + 400 + 50);
  assert.equal(d.totals.outputTokens, 200 + 40 + 5);
  assert.equal(d.totals.tokens, d.totals.inputTokens + d.totals.outputTokens);
  // Suma dni = kafelek (wykres i kafelek pokazują ten sam okres).
  assert.equal(d.days.reduce((s, x) => s + x.inputTokens, 0), d.totals.inputTokens);
  assert.equal(d.days.reduce((s, x) => s + x.outputTokens, 0), d.totals.outputTokens);
  assert.ok(d.days.every((x) => x.tokens === x.inputTokens + x.outputTokens));
  assert.equal(d.totals.unpriced, 1);
  assert.equal(d.period, "9 listopada – 8 grudnia 2026");
  // Przy 30 dniach krótki podpis na osi, pełna nazwa dnia w podpowiedzi i tabeli.
  assert.equal(d.days.at(-1).label, "8.12");
  assert.equal(d.days.at(-1).title, "wtorek, 8 grudnia");
  assert.equal(buildDashboard(KEYS, [], [], estimateCost).days.at(-1).label, "wt., 8.12");
});

test("odmiana: 1 wywołanie, 2–4 wywołania, 5+ wywołań, 12–14 wywołań, 22 wywołania", () => {
  const f = (n) => plural(n, "wywołanie", "wywołania", "wywołań");
  assert.deepEqual([1, 2, 4, 5, 11, 12, 14, 21, 22, 25, 102, 112].map(f), [
    "wywołanie",
    "wywołania",
    "wywołania",
    "wywołań",
    "wywołań",
    "wywołań",
    "wywołań",
    "wywołań",
    "wywołania",
    "wywołań",
    "wywołania",
    "wywołań",
  ]);
});

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("dostęp: każda strona i akcja panelu sprawdza ADMIN_EMAILS, zanim przeczyta dane", () => {
  for (const [file, loader] of [
    ["app/admin/dashboard/page.tsx", "loadAdminDashboard("],
    ["app/admin/users/page.tsx", "loadAdminUsers("],
    ["app/api/admin/users/route.ts", "setAccountBan("],
  ]) {
    const src = read(file);
    const guard = src.indexOf("await requireAdmin(");
    assert.ok(guard > 0, `${file}: brak requireAdmin`);
    assert.ok(src.indexOf(loader) > guard, `${file}: dane czytane przed sprawdzeniem dostępu`);
    // Po odmowie strona kończy się od razu: przekierowanie na logowanie albo „Brak dostępu”.
    assert.match(src.slice(guard, src.indexOf(loader)), /if \(!access\.ok\)/);
  }
  // Wykresy dostają gotowe liczby ze strony – same niczego nie pobierają.
  const charts = read("components/admin/DashboardCharts.tsx");
  assert.doesNotMatch(charts, /fetch\(|process\.env/);
  const imports = charts.split("\n").filter((line) => line.startsWith("import "));
  assert.ok(imports.every((line) => !/supabase|\/adminStats"|\/adminAccess"/.test(line)), imports.join("\n"));
});

test("dostęp: dane panelu czytają tylko strony i akcja chronione requireAdmin", () => {
  const root = new URL("../", import.meta.url).pathname;
  const files = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (/\.(ts|tsx)$/.test(name)) files.push(path.slice(root.length));
    }
  };
  for (const dir of ["app", "components", "lib"]) walk(join(root, dir));
  const importers = files.filter((f) => /from "(@\/lib|\.)\/adminStats"/.test(readFileSync(join(root, f), "utf8"))).sort();
  assert.deepEqual(importers, ["app/admin/dashboard/page.tsx", "app/admin/users/page.tsx", "app/api/admin/users/route.ts"]);
});

test("produkty z katalogu: z pytania osoby, gdy asystent sprawdził katalog; do bazy same identyfikatory", () => {
  const agent = read("lib/agent.ts");
  const runChat = agent.indexOf("export async function runChat(");
  assert.ok(runChat > 0);
  assert.ok(agent.indexOf("let catalogChecked = false") > runChat, "stan tworzony w runChat");
  assert.ok(agent.indexOf("createCatalogTool(() =>") > runChat, "narzędzie katalogu tworzone w runChat");
  // Liczymy słowa osoby (nie zapytanie modelu do katalogu) i tylko po sprawdzeniu katalogu.
  assert.match(agent, /if \(catalogChecked\) \{\s*const named = produktyZPytania\(userText\);/);
  assert.match(agent, /usage\?\.products\(named\)/);
  // Dziennik serwera: sama liczba, bez treści pytania i bez nazw produktów.
  assert.match(agent, /console\.info\("\[statystyka\] katalog sprawdzony", \{ produktyZNazwy: named\.length \}\)/);
  assert.doesNotMatch(read("lib/catalog.ts"), /wskazaneProdukty/);
  // Narzędzie nie ma wspólnego stanu na poziomie modułu.
  assert.doesNotMatch(read("lib/catalog.ts"), /^export const katalogProduktow/m);
  // Kolumnę zapisuje tylko rejestr użycia (klucz secret, po sprawdzeniu logowania), a czyta tylko pulpit
  // (strona pulpitu wymienia ją tylko w opisie kafelka).
  const root = new URL("../", import.meta.url).pathname;
  const users = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (/\.(ts|tsx)$/.test(name) && readFileSync(path, "utf8").includes("catalog_products")) users.push(path.slice(root.length));
    }
  };
  for (const dir of ["app", "components", "lib"]) walk(join(root, dir));
  assert.deepEqual(users.sort(), ["app/admin/dashboard/page.tsx", "lib/adminStats.ts", "lib/adminStatsCore.ts", "lib/rateLimit.ts", "lib/rateLimitCore.ts"]);
  assert.match(read("lib/adminStats.ts"), /usageSince\(db, since, true\)/);
});

const isAdmin = (e) => adminEmails("szef@firma.pl, Admin2@Firma.pl ").includes((e ?? "").toLowerCase());

test("tabela kont: rozmowy, tokeny 7 dni i dziś, zablokowane próby (bez akcji panelu), stan", () => {
  const accounts = [
    { id: "a", email: "ania@firma.pl", created_at: "2026-11-01T10:00:00Z", last_sign_in_at: "2026-12-08T07:00:00Z", banned_until: null },
    { id: "b", email: "bartek@firma.pl", created_at: "2026-11-02T10:00:00Z", last_sign_in_at: null, banned_until: "2126-01-01T00:00:00Z" },
    { id: "s", email: "szef@firma.pl", created_at: "2026-10-01T10:00:00Z", last_sign_in_at: null, banned_until: "2026-12-01T00:00:00Z" },
  ];
  const usage = [
    u("2026-12-08T08:00:00Z", "a", "m", 100, 50),
    u("2026-12-06T08:00:00Z", "a", "m", 10, 10),
    u("2026-12-07T08:00:00Z", "b", "m", 5, 5),
  ];
  const events = [
    { created_at: "2026-12-08T08:00:00Z", user_id: "b", kind: "odrzucone wejście" },
    { created_at: "2026-12-08T08:00:00Z", user_id: "b", kind: "limit dzienny" },
    { created_at: "2026-12-08T08:00:00Z", user_id: "s", kind: "blokada konta" },
  ];
  const rows = buildUserRows(accounts, ["a", "a", "b", null], usage, events, "2026-12-08", isAdmin, NOW);
  const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
  assert.equal(byId.a.conversations, 2);
  assert.equal(byId.a.tokens7, 170);
  assert.equal(byId.a.tokensToday, 150);
  assert.equal(byId.b.blockedAttempts, 2);
  assert.equal(byId.s.blockedAttempts, 0); // akcja administratora to nie „zablokowana próba”
  assert.equal(byId.b.banned, true);
  assert.equal(byId.s.banned, false); // blokada już minęła
  assert.equal(byId.s.isAdmin, true);
  assert.equal(isBanned("nie-data", NOW), false);
});

test("wyszukiwanie po e-mailu i sortowanie po zużyciu", () => {
  const rows = [
    { id: "1", email: "ania@firma.pl", tokens7: 10, tokensToday: 5, conversations: 1, blockedAttempts: 0, createdAt: null },
    { id: "2", email: "bartek@firma.pl", tokens7: 90, tokensToday: 0, conversations: 4, blockedAttempts: 1, createdAt: null },
    { id: "3", email: "cela@inna.pl", tokens7: 50, tokensToday: 50, conversations: 0, blockedAttempts: 0, createdAt: null },
  ];
  const q = parseUsersQuery({});
  assert.deepEqual(q, { q: "", sort: "tokeny7", dir: "desc" });
  assert.deepEqual(filterAndSort(rows, q).map((r) => r.id), ["2", "3", "1"]);
  assert.deepEqual(filterAndSort(rows, parseUsersQuery({ sort: "tokenyDzis" })).map((r) => r.id), ["3", "1", "2"]);
  assert.deepEqual(filterAndSort(rows, parseUsersQuery({ sort: "tokeny7", kierunek: "rosnaco" })).map((r) => r.id), ["1", "3", "2"]);
  assert.deepEqual(filterAndSort(rows, parseUsersQuery({ q: " FIRMA.pl " })).map((r) => r.id), ["2", "1"]);
  // Nieznane wartości z adresu – domyślne, nie błąd.
  assert.deepEqual(parseUsersQuery({ sort: "user_id; drop", kierunek: "x", q: ["a", "b"] }), { q: "", sort: "tokeny7", dir: "desc" });
  assert.equal(parseUsersQuery({ q: "x".repeat(500) }).q.length, 100);
});

test("blokada: poprawne dane, nie siebie, nie administratora; odblokować wolno", () => {
  const ok = banRequestSchema.safeParse({ userId: "11111111-1111-4111-8111-111111111111", action: "zablokuj" });
  assert.equal(ok.success, true);
  assert.equal(banRequestSchema.safeParse({ userId: "abc", action: "zablokuj" }).success, false);
  assert.equal(banRequestSchema.safeParse({ userId: "11111111-1111-4111-8111-111111111111", action: "usun" }).success, false);
  assert.equal(banRequestSchema.safeParse({ userId: "11111111-1111-4111-8111-111111111111" }).success, false);

  const admin = { id: "me" };
  assert.match(banDecision(admin, { id: "me", email: "inny@firma.pl" }, "zablokuj", isAdmin).message, /własnego/);
  assert.match(banDecision(admin, { id: "x", email: "ADMIN2@firma.pl" }, "zablokuj", isAdmin).message, /administratora/);
  assert.deepEqual(banDecision(admin, { id: "x", email: "ania@firma.pl" }, "zablokuj", isAdmin), { ok: true });
  assert.deepEqual(banDecision(admin, { id: "x", email: "szef@firma.pl" }, "odblokuj", isAdmin), { ok: true });
});
