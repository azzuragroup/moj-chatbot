import assert from "node:assert/strict";
import { test } from "node:test";
import { checkLimitWith, WINDOW_MS } from "../lib/rateLimitCore.ts";
import { checkChatMessage } from "../lib/blockedPhrases.ts";

// Licznik w pamięci zamiast tabeli api_usage. Działa jak zapytanie w lib/rateLimit.ts:
// zwraca wywołania tylko tej osoby (user_id) i tylko późniejsze niż `since`.
function memoryStore() {
  const rows = [];
  return {
    rows,
    clock: { now: new Date("2026-12-03T09:00:00Z") },
    async recent(userId, since, max) {
      return rows
        .filter((r) => r.userId === userId && r.at > since)
        .map((r) => r.at)
        .sort((a, b) => a - b)
        .slice(0, max);
    },
    async tokensSince() {
      return 0;
    },
    async record(entry) {
      rows.push({ ...entry, at: this.clock.now });
      return rows.length;
    },
  };
}

const A = { id: "konto-a", email: "a@przyklad.pl" };
const B = { id: "konto-b", email: "b@przyklad.pl" };
const LIMIT = 50;

// Jedno „wywołanie” = sprawdzenie limitu. Modelu nie wołamy – licznik działa przed nim.
const call = (store, user, now) => checkLimitWith(store, user, "/api/agent", null, { perHour: LIMIT, dailyTokens: 10_000 }, now);

test("próg: 50 wywołań przechodzi, 51. jest odrzucane, po godzinie znów można pisać", async () => {
  const store = memoryStore();
  const start = store.clock.now;

  // 50 wywołań w ciągu 50 minut (co minutę).
  for (let i = 0; i < LIMIT; i++) {
    store.clock.now = new Date(start.getTime() + i * 60_000);
    const r = await call(store, A, store.clock.now);
    assert.equal(r.ok, true, `wywołanie nr ${i + 1} powinno przejść`);
  }

  // 51. wywołanie w 50. minucie: odmowa 429. Najstarsze wywołanie (9:00) wypadnie z okna o 10:00.
  store.clock.now = new Date(start.getTime() + 50 * 60_000);
  const over = await call(store, A, store.clock.now);
  assert.equal(over.ok, false);
  assert.equal(over.status, 429);
  assert.equal(over.message, "Wykorzystano limit 50 zapytań na godzinę. Spróbuj ponownie za 10 minut.");
  assert.equal(store.rows.length, 50, "odrzucone wywołanie nie jest liczone");

  // Godzinę po pierwszym wywołaniu miejsce się zwalnia.
  store.clock.now = new Date(start.getTime() + WINDOW_MS);
  const later = await call(store, A, store.clock.now);
  assert.equal(later.ok, true, "po godzinie licznik znów pozwala pisać");
});

test("każde konto ma własny licznik: limit wyczerpany na A nie blokuje B", async () => {
  const store = memoryStore();
  const now = store.clock.now;
  for (let i = 0; i < LIMIT; i++) assert.equal((await call(store, A, now)).ok, true);
  assert.equal((await call(store, A, now)).status, 429, "konto A jest zablokowane");

  for (let i = 0; i < LIMIT; i++) {
    assert.equal((await call(store, B, now)).ok, true, `konto B, wywołanie nr ${i + 1}`);
  }
  assert.equal((await call(store, B, now)).status, 429, "konto B ma swój własny próg 50");
  assert.equal(store.rows.filter((r) => r.userId === A.id).length, 50);
  assert.equal(store.rows.filter((r) => r.userId === B.id).length, 50);
});

test("licznik niedostępny: odmowa 503, nie przepuszczamy bez limitu", async () => {
  const broken = { recent: async () => null, tokensSince: async () => 0, record: async () => 1 };
  assert.equal((await call(broken, A, new Date())).status, 503);
  const cannotSave = { recent: async () => [], tokensSince: async () => 0, record: async () => null };
  assert.equal((await call(cannotSave, A, new Date())).status, 503);
});

test("walidacja przepuszcza zwykłe pytania do agenta", () => {
  const questions = [
    "Napisz post na LinkedIn o płycie BoardeX do zabudowy poddasza, pod SEO, z niebieskimi emotkami.",
    "Jaka jest różnica między deskami Dragonwood ze świerku a z modrzewia? Klient pyta o elewację domu.",
    "Przygotuj odpowiedź na maila: klient z Krakowa prosi o instrukcję montażu płyt Betopan na zewnątrz i pyta o czas dostawy.",
    "Zapisz notatkę: w piątek zadzwonić do hurtowni w Poznaniu w sprawie sklejki wodoodpornej.",
    "Popraw poprzednią wersję posta – jest za długa, zostaw trzy zdania i dodaj zdjęcie tarasu z desek opalanych.",
  ];
  for (const text of questions) {
    assert.equal(checkChatMessage({ role: "user", parts: [{ type: "text", text }] }), null, text);
  }
});

import { dailyLimitMessage, nextWarsawMidnight, warsawDayStart } from "../lib/rateLimitCore.ts";

test("limit dzienny: 10 000 tokenów od północy czasu polskiego, osobno od godzinowego", async () => {
  const now = new Date("2026-12-03T21:30:00Z"); // 22:30 w Polsce (zima, UTC+1)
  assert.equal(warsawDayStart(now).toISOString(), "2026-12-02T23:00:00.000Z");
  assert.equal(nextWarsawMidnight(now).toISOString(), "2026-12-03T23:00:00.000Z");
  assert.equal(warsawDayStart(new Date("2026-07-01T10:00:00Z")).toISOString(), "2026-06-30T22:00:00.000Z"); // lato, UTC+2
  const store = { recent: async () => [], tokensSince: async () => 10_000, record: async () => 1, limitHit: async () => {} };
  const r = await checkLimitWith(store, A, "/api/agent", null, { perHour: 50, dailyTokens: 10_000 }, now);
  assert.equal(r.status, 429);
  assert.equal(r.message, dailyLimitMessage(10_000, nextWarsawMidnight(now), now));
  assert.match(r.message, /^Dzienny limit 10 000 tokenów się skończył\. Odnowi się o północy czasu polskiego \(za 1 h 30 min\)\.$/);
  const ok = await checkLimitWith({ ...store, tokensSince: async () => 9_999 }, A, "/api/agent", null, { perHour: 50, dailyTokens: 10_000 }, now);
  assert.equal(ok.ok, true);
});

import { createUsageRecorder } from "../lib/rateLimitCore.ts";

// Licznik w pamięci z tokenami – działa jak tabela api_usage: wiersz na wywołanie,
// tokeny dopisywane po wywołaniu modelu (createUsageRecorder), suma od północy czasu polskiego.
function tokenStore() {
  const rows = [];
  return {
    rows,
    clock: { now: new Date() },
    async recent(userId, since) {
      return rows.filter((r) => r.userId === userId && r.at > since).map((r) => r.at);
    },
    async tokensSince(userId, since) {
      return rows.filter((r) => r.userId === userId && r.at >= since).reduce((s, r) => s + r.input + r.output, 0);
    },
    async record(entry) {
      rows.push({ ...entry, at: this.clock.now, input: 0, output: 0 });
      return rows.length; // numer wiersza = id
    },
  };
}

/** Jedno „wywołanie modelu” bez modelu: sprawdzenie limitów, potem zapis tokenów w wierszu. */
async function callAt(store, user, now, tokens) {
  store.clock.now = now;
  const r = await checkLimitWith(store, user, "/api/agent", null, { perHour: 50, dailyTokens: 10_000 }, now);
  if (r.ok && tokens) {
    const row = store.rows[r.usageId - 1];
    const usage = createUsageRecorder(async (t) => {
      row.input = t.inputTokens;
      row.output = t.outputTokens;
    });
    await usage.add("model-testowy", { inputTokens: tokens / 2, outputTokens: tokens / 2 });
  }
  return r;
}

test("rejestr użycia: produkty z katalogu bez powtórek, błąd ich zapisu nie gubi tokenów", async () => {
  const writes = [];
  const usage = createUsageRecorder(
    async (t) => writes.push(["tokeny", t.inputTokens, t.outputTokens]),
    async (slugs) => {
      writes.push(["produkty", slugs]);
      throw new Error("brak kolumny");
    },
  );
  await usage.add("m", { inputTokens: 10, outputTokens: 2 });
  await usage.products(new Set(["tromer-mood", "plyta-boardex"]));
  await usage.products(["plyta-boardex", "plyta-boardex", ""]);
  await usage.products([]); // nic do zapisania
  await usage.add("m", { inputTokens: 5, outputTokens: 1 });
  assert.deepEqual(writes, [
    ["tokeny", 10, 2],
    ["produkty", ["plyta-boardex", "tromer-mood"]],
    ["produkty", ["plyta-boardex"]],
    ["tokeny", 15, 3],
  ]);
  // Bez funkcji zapisu produktów (inne miejsca z modelem) – nic się nie dzieje.
  await createUsageRecorder(async () => {}).products(["fibrex"]);
});

test("limit dzienny: zużycie z wczoraj się nie liczy, przy 10 000 tokenów dzisiaj kolejne wywołanie jest odrzucane", async () => {
  const store = tokenStore();
  // Wczoraj 23:30 czasu polskiego (4.12, zima UTC+1): całe 10 000 tokenów.
  assert.equal((await callAt(store, A, new Date("2026-12-04T22:30:00Z"), 10_000)).ok, true);
  // Wczoraj 23:45 – limit wyczerpany, odmowa.
  assert.equal((await callAt(store, A, new Date("2026-12-04T22:45:00Z"))).status, 429);

  // Dziś 00:05 (5.12): wczorajsze tokeny się nie liczą – można pisać.
  const morning = await callAt(store, A, new Date("2026-12-04T23:05:00Z"), 6_000);
  assert.equal(morning.ok, true, "po północy czasu polskiego limit się odnowił");
  assert.equal(await store.tokensSince(A.id, warsawDayStart(new Date("2026-12-04T23:05:00Z"))), 6_000);

  // Dziś 9:00: kolejne 4 000 → razem 10 000 tokenów dzisiaj.
  assert.equal((await callAt(store, A, new Date("2026-12-05T08:00:00Z"), 4_000)).ok, true);

  // Dziś 9:10: przy 10 000 tokenów kolejne wywołanie jest odrzucone, z godziną odnowienia.
  const blocked = await callAt(store, A, new Date("2026-12-05T08:10:00Z"));
  assert.equal(blocked.ok, false);
  assert.equal(blocked.status, 429);
  assert.equal(blocked.message, "Dzienny limit 10 000 tokenów się skończył. Odnowi się o północy czasu polskiego (za 14 h 50 min).");

  // Konto B ma własny dzienny licznik.
  assert.equal((await callAt(store, B, new Date("2026-12-05T08:10:00Z"))).ok, true);
});
