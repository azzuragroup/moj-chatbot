// Panel administratora: liczby z 7 dni, koszt (szacunek / brak danych), tabela kont, blokada. Bez bazy.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  banDecision,
  banRequestSchema,
  buildDashboard,
  buildUserRows,
  filterAndSort,
  isBanned,
  lastDayKeys,
  parseUsersQuery,
  periodLabel,
  warsawDateKey,
} from "../lib/adminStatsCore.ts";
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

test("koszt: „brak danych”, gdy żadne wywołanie z tokenami nie ma ceny; zero tylko bez zużycia", () => {
  const onlyUnknown = buildDashboard(KEYS, [u("2026-12-08T08:00:00Z", "a", "a, b", 100, 100)], [], estimateCost);
  assert.equal(onlyUnknown.totals.cost, null);
  const nothing = buildDashboard(KEYS, [], [], estimateCost);
  assert.equal(nothing.totals.cost, 0);
  assert.equal(estimateCost("google/gemini-3.8-flash", 0, 0), 0);
  assert.equal(estimateCost(null, 10, 10), null);
  assert.equal(estimateCost("openai/text-embedding-3-small, google/gemini-3.8-flash", 10, 10), null);
  assert.ok(Object.values(MODEL_PRICES).every((p) => p.input >= 0 && p.output >= 0));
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
