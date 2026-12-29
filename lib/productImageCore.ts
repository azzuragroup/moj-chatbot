/** Obraz produktu do posta: polecenie dla modelu, zdjęcie ze strony firmy i dopasowanie produktu. Bez sieci – testowane w Node. */
import { z } from "zod";

export const productImageSchema = z.discriminatedUnion("tryb", [
  z.strictObject({ tryb: z.literal("strona"), slug: z.string().regex(/^[a-z0-9-]{1,80}$/, "Wybierz produkt.") }),
  z.strictObject({
    tryb: z.literal("ai"),
    slug: z.string().regex(/^[a-z0-9-]{1,80}$/, "Wybierz produkt."),
    pionowy: z.boolean(),
    pomysl: z.string().trim().max(300, "Opis obrazu może mieć najwyżej 300 znaków."),
  }),
]);

/** Nazwa pliku mówi, skąd jest obraz. Po niej edytor pokazuje przypomnienie o sprawdzeniu. */
export const AI_PREFIX = "obraz-ai-";
export const isAiImage = (name: string) => name.toLowerCase().startsWith(AI_PREFIX);

/** Główne zdjęcie ze strony produktu. Tylko z naszej strony i tylko z folderu ze zdjęciami. */
export function pagePhoto(html: string): string | null {
  const tag = /<meta[^>]+property=["']og:image["'][^>]*>/i.exec(html)?.[0] ?? "";
  const url = /content=["']([^"']+)["']/i.exec(tag)?.[1] ?? "";
  return /^https:\/\/azzuragroup\.com\/wp-content\/uploads\/[\w./-]+\.(jpe?g|png|webp)$/i.test(url) && !url.includes("..") ? url : null;
}

/** Pełny rozmiar zamiast pomniejszonego: „plik-1024x512.webp” → „plik.webp”. */
export const fullSize = (url: string) => url.replace(/-\d+x\d+(\.\w+)$/, "$1");

type Facts = { nazwa: string; opis: string; zastosowania: string[] };

/** Polecenie: prawdziwy produkt ze zdjęcia w realistycznej scenie. `scena` to numer zastosowania, gdy osoba nie podała pomysłu. */
export function productPrompt(p: Facts, pomysl: string, scena: number, wzor: boolean) {
  return [
    "Zrób realistyczne zdjęcie reklamowe produktu budowlanego, nie do odróżnienia od fotografii z planu zdjęciowego.",
    `Produkt: ${p.nazwa}. ${p.opis}`,
    `Scena: ${pomysl || `zastosowanie produktu: ${p.zastosowania[scena % Math.max(1, p.zastosowania.length)] ?? "nowoczesny budynek"}`}.`,
    wzor
      ? "Załączone zdjęcie pokazuje ten produkt. Zachowaj jego kształt, kolor, fakturę, proporcje, grubość i opakowanie razem z etykietą dokładnie takie jak na zdjęciu. Zmień tylko otoczenie, światło i ujęcie. Niczego do produktu nie dodawaj."
      : "Pokaż produkt zgodnie z opisem, bez wymyślania cech, których w nim nie ma.",
    "Fotografia: pełna klatka, obiektyw 35–50 mm, naturalne światło dzienne, prawdziwe cienie i odbicia, widoczna faktura materiałów, poprawna perspektywa i skala, spokojne kolory. Wnętrza i budynki jak w Polsce, zwyczajne i zadbane.",
    "Montaż i użycie mają być zgodne z praktyką budowlaną. Bez ludzi patrzących w obiektyw.",
    "Bez napisów, cyfr, znaków wodnych i logo, poza etykietą, która jest na opakowaniu na zdjęciu wzorcowym. Bez wyglądu grafiki komputerowej, bez przesadnego połysku i efektów.",
  ].join("\n");
}

const plain = (text: string) => text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replaceAll("ł", "l");
/** Słowa, które same nie wskazują produktu. */
const GENERIC = new Set("plyta plyty plytki panel panele azzura masaf plast poliweglan poliweglanu sklejka sklejki laminowane system elewacyjny kolekcja podlog drewno opalane cementowo drzazgowa scienne multi purpose filler wood".split(" "));

/** Produkt, o którym jest post. Najpierw pełna nazwa w tytule albo treści, potem słowa z nazwy. Nie wiadomo: pusty tekst. */
export function guessProduct(post: { tytul: string; tekst: string }, products: { slug: string; nazwa: string }[]): string {
  for (const text of [plain(post.tytul), plain(post.tekst)]) {
    const full = products.filter((p) => text.includes(plain(p.nazwa))).sort((a, b) => b.nazwa.length - a.nazwa.length)[0];
    if (full) return full.slug;
    const words = new Set(text.split(/[^a-z0-9]+/));
    const scored = products
      .map((p) => ({ slug: p.slug, n: plain(p.nazwa).split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !GENERIC.has(w) && words.has(w)).length }))
      .sort((a, b) => b.n - a.n);
    if (scored[0]?.n && scored[0].n > (scored[1]?.n ?? 0)) return scored[0].slug;
  }
  return "";
}
