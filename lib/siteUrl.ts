/**
 * Publiczny adres aplikacji (nie sekret). Używany tylko tam, gdzie adres musi być pełny
 * i stały: obraz podglądu linku i ikony w metadanych, ostatnia plansza rolki.
 * Logowanie (e-mail, Google) bierze adres powrotu z bieżącego zapytania, nie stąd.
 *
 * Kolejność: NEXT_PUBLIC_SITE_URL → na produkcji domena aplikacji → lokalny serwer.
 */
export const PRODUCTION_SITE_URL = "https://asystent.azzuragroup.com";
export const LOCAL_SITE_URL = "http://localhost:3000";

export function resolveSiteUrl(raw: string | undefined | null, production: boolean): URL {
  const fallback = production ? PRODUCTION_SITE_URL : LOCAL_SITE_URL;
  const value = raw?.trim();
  if (value) {
    try {
      const url = new URL(value);
      if ((url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password) {
        return new URL(url.origin);
      }
    } catch {
      // Zły zapis w zmiennej – używamy adresu domyślnego.
    }
  }
  return new URL(fallback);
}

export function siteUrl(): URL {
  return resolveSiteUrl(process.env.NEXT_PUBLIC_SITE_URL, process.env.NODE_ENV === "production" && process.env.VERCEL_ENV !== "preview");
}
