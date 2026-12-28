// Testy katalogu produktów i linków w czacie. Nie wywołują modelu.
import assert from "node:assert/strict";
import { test } from "node:test";
import { PRODUKTY, produktPoSlugu, produktyZPytania, szukajProduktow, wskazaneProdukty } from "../lib/catalogData.ts";
import { splitLinks } from "../components/links.ts";

test("katalog: 38 produktów z unikalnymi linkami do azzuragroup.com", () => {
  assert.equal(PRODUKTY.length, 38);
  const linki = new Set(PRODUKTY.map((p) => p.link));
  assert.equal(linki.size, 38);
  for (const p of PRODUKTY) assert.match(p.link, /^https:\/\/azzuragroup\.com\/produkty\/[a-z0-9-]+\/$/, p.nazwa);
});

test("katalog: bez cen i bez pustych pól", () => {
  for (const p of PRODUKTY) {
    const tekst = JSON.stringify(p);
    assert.doesNotMatch(tekst, /\d\s?(zł|pln|€|eur)\b|\bcena\b|\bceny\b/i, p.nazwa);
    for (const pole of ["formaty", "grubosci", "zastosowania", "cechy"]) {
      assert.ok(p[pole].length > 0, `${p.nazwa}: ${pole}`);
    }
    assert.ok(p.opis.length > 20, p.nazwa);
  }
  const dragonwood = PRODUKTY.find((p) => p.slug === "dragonwood");
  assert.deepEqual(dragonwood.formaty, ["brak danych na stronie"]);
});

test("wyszukiwanie po nazwie, marce i zastosowaniu", () => {
  const pierwszy = (q) => szukajProduktow(q)[0]?.slug;
  assert.equal(pierwszy("BoardeX"), "plyta-boardex");
  assert.equal(pierwszy("Fibrex A1"), "fibrex");
  assert.equal(pierwszy("panele akustyczne do szpitala"), "tromer-mediceil");
  assert.equal(pierwszy("masa szpachlowa do łazienki"), "handycoat-washable");
  assert.equal(pierwszy("sklejka antypoślizgowa"), "sklejka-hexa");
  assert.ok(szukajProduktow("ogrzewanie podłogowe").some((p) => p.slug === "azzura-thermofloor"));
  assert.ok(szukajProduktow("sufit do biura").slice(0, 3).every((p) => p.marka === "Tromer"));
  assert.deepEqual(szukajProduktow("pogoda w Krakowie"), []);
  assert.deepEqual(szukajProduktow(""), []);
  assert.ok(szukajProduktow("płyta").length <= 5);
});

test("statystyka: liczą się produkty wskazane z nazwy albo marki, nie wyniki ogólnych pytań", () => {
  const w = (q) => wskazaneProdukty(q, szukajProduktow(q));
  // Nazwa albo marka.
  assert.deepEqual(w("BoardeX"), ["plyta-boardex"]);
  assert.deepEqual(w("Jaka jest klasa reakcji na ogień płyty BoardeX"), ["plyta-boardex"]);
  assert.deepEqual(w("BoardeXu"), ["plyta-boardex"]);
  assert.deepEqual(w("BoardeX i Fibrex"), ["plyta-boardex", "fibrex"]);
  assert.deepEqual(w("Dragonwood"), ["dragonwood"]);
  assert.deepEqual(w("płyta HPL"), ["plyty-hpl"]);
  assert.deepEqual(w("Muxboard"), ["plyta-muxboard"]);
  // Dokładniejsze dopasowanie wygrywa z samą marką.
  assert.deepEqual(w("Tromer Mood"), ["tromer-mood"]);
  assert.deepEqual(w("Tromer Mood i BoardeX"), ["plyta-boardex", "tromer-mood"]);
  assert.deepEqual(w("Masaf poliwęglan komorowy"), ["masaf-poliweglan-komorowy"]);
  assert.deepEqual(w("ADO panele ścienne"), ["ado-panele-scienne"]);
  // Sama marka: produkty tej marki z wyniku wyszukiwania.
  assert.ok(w("Tromer").length > 1 && w("Tromer").every((s) => s.startsWith("tromer-")));
  // Ogólne pytania: nic.
  for (const q of [
    "płyty na elewację",
    "panele akustyczne do biura",
    "sufit akustyczny do szpitala",
    "podłoga do biura",
    "poliwęglan lity",
    "poliwęglan na zadaszenie",
    "opalane drewno elewacja",
    "sklejka",
    "plastikowe płyty",
    "primer do ścian",
    "produkty Azzura do łazienki",
  ]) {
    assert.deepEqual(w(q), [], q);
  }
  assert.deepEqual(w("Azzura Fibrex"), ["fibrex"]);
  // Tylko produkty z podanego wyniku wyszukiwania.
  assert.deepEqual(wskazaneProdukty("BoardeX", []), []);
  assert.equal(produktPoSlugu("plyta-boardex")?.nazwa, "Płyta BoardeX");
  assert.equal(produktPoSlugu("nie-ma-takiego"), undefined);
});

test("linki w czacie: [opis](https) i gołe adresy, bez javascript:", () => {
  assert.deepEqual(splitLinks("Zobacz [Płyta BoardeX](https://azzuragroup.com/produkty/plyta-boardex/)."), [
    { text: "Zobacz " },
    { text: "Płyta BoardeX", href: "https://azzuragroup.com/produkty/plyta-boardex/" },
    { text: "." },
  ]);
  assert.deepEqual(splitLinks("Więcej: https://azzuragroup.com/produkty/fibrex/."), [
    { text: "Więcej: " },
    { text: "https://azzuragroup.com/produkty/fibrex/", href: "https://azzuragroup.com/produkty/fibrex/" },
    { text: "." },
  ]);
  assert.deepEqual(splitLinks("[klik](javascript:alert(1))"), [{ text: "[klik](javascript:alert(1))" }]);
  assert.deepEqual(splitLinks("Bez linków."), [{ text: "Bez linków." }]);
});

test("statystyka z pytania osoby: nazwa albo marka w jej słowach, nie w zapytaniu modelu", () => {
  assert.deepEqual(produktyZPytania("Jaka jest klasa reakcji na ogień płyty BoardeX?"), ["plyta-boardex"]);
  assert.deepEqual(produktyZPytania("Czym różni się Tromer Mood od innych paneli?"), ["tromer-mood"]);
  assert.deepEqual(produktyZPytania("Porównaj BoardeX i Fibrex na elewacji wentylowanej").sort(), ["fibrex", "plyta-boardex"]);
  assert.deepEqual(produktyZPytania("Masaf poliwęglan komorowy – jakie grubości?"), ["masaf-poliweglan-komorowy"]);
  // Sama marka: najwyżej 5 produktów tej marki z wyszukiwania.
  const tromer = produktyZPytania("Jakie produkty ma Tromer?");
  assert.ok(tromer.length > 0 && tromer.length <= 5 && tromer.every((s) => s.startsWith("tromer-")));
  // Ogólne pytania nic nie liczą, nawet jeśli model sam wpisze nazwę produktu do katalogu.
  for (const q of ["Co polecacie na elewację?", "Jaki poliwęglan na zadaszenie tarasu?", "primer do ścian",
    "Potrzebuję płyty na ścianę w łazience, co z Azzura?", ""]) {
    assert.deepEqual(produktyZPytania(q), [], q);
  }
});
