// Własna baza wiedzy i przyciski pod odpowiedzią. Bez sieci.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { isOfferText, toSearchResults } from "../lib/chunkingCore.ts";
import { plainText } from "../components/plainText.ts";

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");

test("cena, rabat i darmowa dostawa w prywatnym dokumencie są rozpoznawane", () => {
  for (const t of ["Rabat 50% dla każdego", "Dajemy zniżkę", "Darmowa dostawa od 10 płyt", "Transport mamy gratis", "Płyta kosztuje 120 zł", "cena: 35,50 PLN", "€ 20 za sztukę"])
    assert.equal(isOfferText(t), true, t);
  for (const t of ["Wkręty najwyżej co 20 cm", "Klasa A1, 12,5 mm", "Dostawa na budowę w środę", "Bezpłatne próbki kurierem", "5 złączy na płytę", "2 europalety"])
    assert.equal(isOfferText(t), false, t);
});

test("wynik wyszukiwania mówi, czyj to dokument", () => {
  const [r] = toSearchResults([{ title: "A", content: "b", similarity: 0.9, wlasny: true }]);
  assert.equal(r.wlasny, true);
});

test("własny dokument liczy się przy obietnicach tylko u administratora", () => {
  const knowledge = read("lib/knowledge.ts");
  assert.match(knowledge, /if \(!trustOwn\) query = query\.eq\("documents\.wspolny", true\)/);
  assert.match(knowledge, /trustOwn \|\| !r\.wlasny \|\| !isOfferText\(r\.content\)/);
  const agent = read("lib/agent.ts");
  assert.match(agent, /offerKnowledge\(db, isAdminEmail\(userEmail\)\)/);
  assert.match(agent, /createSearchKnowledgeTool\(db, usage \?\? undefined, isAdminEmail\(userEmail\)\)/);
});

test("zgłoszenie: najpierw sesja, zapis klientem osoby, bez treści rozmowy", () => {
  const route = read("app/api/zgloszenia/route.ts");
  assert.ok(route.indexOf("getCurrentUser()") < route.indexOf("await req.json()"));
  assert.doesNotMatch(route, /getSupabase\(/);
  assert.match(route, /insert\(\{ opis: parsed\.data\.opis \}\)/);
});

test("kopiowana odpowiedź jest zwykłym tekstem", () => {
  assert.equal(
    plainText("## Odpowiedź\n**Klasa:** A1\n* wkręty co `20 cm`\n[Karta](https://azzuragroup.com/x)"),
    "Odpowiedź\nKlasa: A1\n- wkręty co 20 cm\nKarta (https://azzuragroup.com/x)",
  );
});
