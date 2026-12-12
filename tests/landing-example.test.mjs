// Przykład sortowania zapytań na górze strony powitalnej: zgodny z zasadami triage w aplikacji. Bez sieci.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { TRIAGE_EXAMPLE, TRIAGE_EXAMPLE_REASON } from "../lib/product.ts";
import { TRIAGE_PRIORITIES } from "../lib/emailTriageCore.ts";

test("przykład: trzy zapytania, każdy priorytet z listy aplikacji i każdy inny", () => {
  assert.equal(TRIAGE_EXAMPLE.length, 3);
  for (const mail of TRIAGE_EXAMPLE) assert.ok(TRIAGE_PRIORITIES.includes(mail.priorytet), mail.priorytet);
  assert.deepEqual(new Set(TRIAGE_EXAMPLE.map((m) => m.priorytet)), new Set(TRIAGE_PRIORITIES));
});

test("przykład: najpilniejsze zapytanie przychodzi ostatnie, więc animacja przesuwa je na górę", () => {
  assert.equal(TRIAGE_EXAMPLE.at(-1).priorytet, "wysoki");
  assert.notEqual(TRIAGE_EXAMPLE[0].priorytet, "wysoki");
});

test("przykład: uzasadnienie to jedno zdanie, bez wykrzykników w całym przykładzie", () => {
  assert.match(TRIAGE_EXAMPLE_REASON, /^[^.!?]+\.$/);
  const all = [TRIAGE_EXAMPLE_REASON, ...TRIAGE_EXAMPLE.flatMap((m) => [m.nadawca, m.temat])].join(" ");
  assert.doesNotMatch(all, /!/);
});

test("strona powitalna pokazuje przykład sortowania zamiast starej rozmowy", () => {
  const landing = readFileSync(new URL("../components/landing/Landing.tsx", import.meta.url), "utf8");
  assert.match(landing, /<TriageDemo mails=\{TRIAGE_EXAMPLE\} reason=\{TRIAGE_EXAMPLE_REASON\} \/>/);
  assert.doesNotMatch(landing, /ChatDemo/);
  const demo = readFileSync(new URL("../components/landing/TriageDemo.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(demo, /fetch\(|supabase|from "ai"|process\.env/);
});
