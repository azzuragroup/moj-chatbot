// Strona główna: poradnik bez modelu, bazy i cen, a każdy link prowadzi do istniejącej strony. Bez sieci.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

const src = readFileSync(new URL("../components/landing/Landing.tsx", import.meta.url), "utf8");

test("strona główna nie woła modelu ani bazy i nie podaje cen", () => {
  assert.doesNotMatch(src, /fetch\(|supabase|from "ai"|process\.env/);
  assert.doesNotMatch(src, /\bzł\b|PLN|€/);
});

test("narzędzia i zdjęcia z poradnika istnieją", () => {
  const links = [...src.matchAll(/href: "(\/[^"]*)"/g)].map((m) => m[1]);
  assert.equal(links.length, 5);
  for (const l of links) assert.ok(existsSync(new URL(`../app${l === "/" ? "" : l}/page.tsx`, import.meta.url)), l);
  for (const [, img] of src.matchAll(/src="(\/[^"]+)"/g)) assert.ok(existsSync(new URL(`../public${img}`, import.meta.url)), img);
});
