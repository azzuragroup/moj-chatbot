// Obraz produktu do posta: polecenie, zdjęcie ze strony i dopasowanie produktu. Bez sieci i bez modelu.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fullSize, guessProduct, isAiImage, pagePhoto, productImageSchema, productPrompt } from "../lib/productImageCore.ts";
import { PRODUKTY } from "../lib/catalogData.ts";
import { MODEL_PRICES } from "../lib/modelPrices.ts";

const og = (url) => `<head><meta property="og:image" content="${url}" /></head>`;

test("zdjęcie tylko z naszej strony, z folderu ze zdjęciami", () => {
  const good = "https://azzuragroup.com/wp-content/uploads/2026/06/A-1024x512.webp";
  assert.equal(pagePhoto(og(good)), good);
  assert.equal(fullSize(good), "https://azzuragroup.com/wp-content/uploads/2026/06/A.webp");
  for (const bad of ["http://azzuragroup.com/wp-content/uploads/a.png", "https://azzuragroup.com.zlo.pl/wp-content/uploads/a.png", "https://azzuragroup.com/wp-content/uploads/../../x.png", "https://azzuragroup.com/wp-content/uploads/a.svg", "http://127.0.0.1/a.png"]) assert.equal(pagePhoto(og(bad)), null, bad);
  assert.equal(pagePhoto("<html></html>"), null);
});

test("każdy produkt z katalogu rozpoznaje się po swojej nazwie w tytule", () => {
  for (const p of PRODUKTY) assert.equal(guessProduct({ tytul: p.nazwa, tekst: "" }, PRODUKTY), p.slug);
  assert.equal(guessProduct({ tytul: "BoardeX na elewacji", tekst: "" }, PRODUKTY), "plyta-boardex");
  assert.equal(guessProduct({ tytul: "Handycoat", tekst: "" }, PRODUKTY), "", "kilka pasujących: wybiera osoba");
  assert.equal(guessProduct({ tytul: "Wesołych Świąt", tekst: "" }, PRODUKTY), "");
});

test("polecenie: prawdziwy produkt, realistyczne zdjęcie, bez napisów", () => {
  const p = { nazwa: "Tromer Mood", opis: "Płyta sufitowa.", zastosowania: ["Biura", "Szkoły"] };
  assert.match(productPrompt(p, "", 3, true), /Szkoły/);
  assert.match(productPrompt(p, "jasny salon", 0, true), /Scena: jasny salon/);
  assert.match(productPrompt(p, "", 0, true), /dokładnie takie jak na zdjęciu/);
  assert.doesNotMatch(productPrompt(p, "", 0, false), /Załączone zdjęcie/);
  assert.match(productPrompt({ ...p, zastosowania: [] }, "", 5, false), /nowoczesny budynek/);
});

test("schemat nie przyjmuje adresu ani dodatkowych pól", () => {
  assert.equal(productImageSchema.safeParse({ tryb: "strona", slug: "tromer-mood" }).success, true);
  assert.equal(productImageSchema.safeParse({ tryb: "strona", slug: "tromer-mood", url: "https://x.pl" }).success, false);
  assert.equal(productImageSchema.safeParse({ tryb: "strona", slug: "../x" }).success, false);
  assert.equal(productImageSchema.safeParse({ tryb: "ai", slug: "tromer-mood", pionowy: true, pomysl: "a".repeat(301) }).success, false);
  assert.ok(isAiImage("obraz-ai-tromer-mood (2).jpg"));
});

test("endpoint: logowanie, dostęp i limit przed modelem; model obrazów ma cenę", () => {
  const code = readFileSync(new URL("../app/api/planer/obraz/route.ts", import.meta.url), "utf8");
  const body = code.slice(code.indexOf("export async function POST"));
  const order = ["getCurrentUser()", "status: 401", "canEditPlan(", "status: 403", "checkRateLimit(", "safeParse(", "findBlockedPhrase(", "mentionsOmittedBrand(", "generateBrandedImage("].map((x) => body.indexOf(x));
  assert.ok(order.every((n, i) => n > (order[i - 1] ?? -1)), String(order));
  const model = /IMAGE_MODEL = "([^"]+)"/.exec(readFileSync(new URL("../lib/imageGen.ts", import.meta.url), "utf8"))[1];
  assert.ok(MODEL_PRICES[model]);
});
