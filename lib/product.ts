/**
 * Teksty produktu w jednym miejscu (zgodne z PRODUKT.md): przykładowe pytanie dla strony
 * powitalnej i dla czatu po zalogowaniu oraz przykład sortowania zapytań do animacji na górze
 * strony powitalnej.
 *
 * Przykład sortowania trzyma się zasad priorytetu z polecenia dla triage (lib/prompt.ts):
 * wstrzymane prace przez brak towaru = wysoki, konkretne zapytanie ofertowe bez pilnego
 * terminu = średni, ogólne pytanie bez terminu = niski. Po zmianie tych zasad sprawdź przykład.
 */
export const PRODUCT_NAME = "Asystent AI Azzura Group";

/** Krótka nazwa (manifest, ikona na ekranie telefonu). */
export const PRODUCT_SHORT_NAME = "Asystent Azzura";

/** Główne hasło ze strony powitalnej. */
export const PRODUCT_TAGLINE = "Zapytania, produkty i social media. W jednej aplikacji.";

/** Opis strony (wyszukiwarki, podgląd linku, manifest) – zgodny z PRODUKT.md. */
export const PRODUCT_DESCRIPTION =
  "Aplikacja dla sprzedaży i marketingu Azzura Group: zapytania ofertowe ocenione według pilności, odpowiedzi " +
  "o produktach z katalogu, plan postów na social media i poranny przegląd rynku.";

export const EXAMPLE_QUESTION =
  "Jaka jest klasa reakcji na ogień płyty BoardeX i do jakich zastosowań się nadaje?";

export type TriageExampleMail = { nadawca: string; temat: string; priorytet: "wysoki" | "średni" | "niski" };

/** Trzy zapytania w kolejności przyjścia (najstarsze pierwsze). Najpilniejsze przychodzi ostatnie. */
export const TRIAGE_EXAMPLE: readonly TriageExampleMail[] = [
  { nadawca: "Klient indywidualny", temat: "Prośba o katalog na przyszły sezon", priorytet: "niski" },
  { nadawca: "Biuro projektowe", temat: "Wycena płyt elewacyjnych do hali", priorytet: "średni" },
  { nadawca: "Wykonawca elewacji", temat: "Brakuje płyt, prace na budowie stoją", priorytet: "wysoki" },
];

/** Uzasadnienie priorytetu najpilniejszego zapytania – jedno zdanie, jak w aplikacji. */
export const TRIAGE_EXAMPLE_REASON = "Prace na budowie stoją przez brak towaru.";
