/**
 * Rolka /rolka (15 sekund, pionowo 9:16): plan czasowy i adres aplikacji do pokazania.
 * Czysta logika bez importów (testowana bezpośrednio w Node: tests/reel.test.mjs).
 * Wygląd i ruch: app/globals.css, sekcja „Rolka”.
 */

/** Długość całej rolki w sekundach. Po tym czasie wszystko stoi na ostatniej planszy. */
export const REEL_SECONDS = 15;

/** Trzy plansze jedna po drugiej, bez przerw: od początku do końca rolki. */
export const REEL_SCENES = [
  { id: "problem", start: 0, end: 3 },
  { id: "co-potrafi", start: 3, end: 10 },
  { id: "marka", start: 10, end: 15 },
] as const;

/** Ile trwa zejście planszy (zanikanie przed następną), w sekundach. */
export const SCENE_EXIT = 0.4;

/** Kiedy pojawia się każda z trzech umiejętności agenta (druga plansza, 3–10 s). */
export const SKILL_STARTS = [3.15, 5.35, 7.55] as const;

/** Czas w sekundach jako wartość CSS (np. „3.15s”) – do zmiennych --at i --off w stylach. */
export function cssSeconds(seconds: number): string {
  return `${Math.round(seconds * 1000) / 1000}s`;
}

/**
 * Adres aplikacji z NEXT_PUBLIC_SITE_URL do pokazania na ostatniej planszy: sama domena
 * (i ścieżka), bez „https://”, parametrów i końcowego „/”. Brak zmiennej albo zły adres: null –
 * wtedy rolka pokazuje samą nazwę agenta.
 */
export function siteAddress(raw: string | undefined | null): string | null {
  const value = raw?.trim();
  if (!value) return null;
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z\d+.-]*:/i.test(value) ? value : `https://${value}`);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (url.username || url.password || !url.hostname) return null;
  const path = url.pathname.replace(/\/+$/, "");
  return url.host + path;
}
