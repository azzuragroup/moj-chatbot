// Rolka /rolka: plan 15 s, adres aplikacji, dostęp bez logowania tylko dla /rolka. Bez sieci.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { REEL_SCENES, REEL_SECONDS, SCENE_EXIT, SKILL_STARTS, cssSeconds, siteAddress } from "../lib/reelCore.ts";
import { isPublicPath } from "../lib/authRedirect.ts";

test("rolka trwa dokładnie 15 s: trzy plansze bez przerw (0–3, 3–10, 10–15)", () => {
  assert.equal(REEL_SECONDS, 15);
  assert.deepEqual(
    REEL_SCENES.map((s) => [s.id, s.start, s.end]),
    [
      ["problem", 0, 3],
      ["co-potrafi", 3, 10],
      ["marka", 10, 15],
    ],
  );
  for (let i = 1; i < REEL_SCENES.length; i++) assert.equal(REEL_SCENES[i].start, REEL_SCENES[i - 1].end);
  assert.equal(REEL_SCENES.at(-1).end, REEL_SECONDS);
  assert.ok(SCENE_EXIT > 0 && SCENE_EXIT < 1);
});

test("trzy umiejętności wchodzą jedna po drugiej w czasie drugiej planszy", () => {
  const skills = REEL_SCENES[1];
  assert.equal(SKILL_STARTS.length, 3);
  for (let i = 0; i < SKILL_STARTS.length; i++) {
    assert.ok(SKILL_STARTS[i] >= skills.start, `umiejętność ${i + 1} za wcześnie`);
    if (i > 0) assert.ok(SKILL_STARTS[i] - SKILL_STARTS[i - 1] >= 2, "każda widoczna sama co najmniej 2 s");
  }
  // Ostatnia zdąży wejść (0,9 s) i chwilę postać przed zejściem planszy.
  assert.ok(SKILL_STARTS.at(-1) + 0.9 + 1 <= skills.end - SCENE_EXIT);
});

test("czas jako wartość CSS", () => {
  assert.equal(cssSeconds(3), "3s");
  assert.equal(cssSeconds(2.6), "2.6s");
  assert.equal(cssSeconds(10 - 0.4), "9.6s");
});

test("adres aplikacji: sama domena (i ścieżka), a bez zmiennej albo przy złym adresie – nic", () => {
  assert.equal(siteAddress(undefined), null);
  assert.equal(siteAddress(""), null);
  assert.equal(siteAddress("   "), null);
  assert.equal(siteAddress("https://agent.azzura.example/"), "agent.azzura.example");
  assert.equal(siteAddress("agent.azzura.example"), "agent.azzura.example");
  assert.equal(siteAddress(" https://agent.azzura.example/app/?ref=x#gora "), "agent.azzura.example/app");
  assert.equal(siteAddress("http://localhost:3000"), "localhost:3000");
  assert.equal(siteAddress("javascript:alert(1)"), null);
  assert.equal(siteAddress("ftp://agent.azzura.example"), null);
  assert.equal(siteAddress("https://jan:haslo@agent.azzura.example"), null);
  assert.equal(siteAddress("https://"), null);
});

test("bez logowania: /, /rolka, logowanie; reszta (także /misje i /admin/security) wymaga logowania", () => {
  for (const path of ["/", "/rolka", "/login", "/login/reset", "/auth/callback", "/manifest.webmanifest", "/apple-icon", "/opengraph-image"]) {
    assert.equal(isPublicPath(path), true, path);
  }
  for (const path of ["/misje", "/admin/security", "/admin/dashboard", "/rolka/cokolwiek", "/rolkaa", "/history", "/loginx", "/opengraph-image/x", "/apple-icon-x", "/manifest.webmanifest/x"]) {
    assert.equal(isPublicPath(path), false, path);
  }
});

test("rolka nie czyta bazy, nie wywołuje modelu i nie pobiera danych", () => {
  for (const file of ["app/rolka/page.tsx", "components/reel/Reel.tsx", "lib/reelCore.ts"]) {
    const src = readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
    assert.doesNotMatch(src, /supabase|from "ai"|@ai-sdk|openrouter|fetch\(|getCurrentUser|process\.env\.(?!NEXT_PUBLIC_SITE_URL\b)/i, file);
  }
});
