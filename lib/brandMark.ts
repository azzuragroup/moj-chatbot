/**
 * Znak marki do ikony, ikony iPhone'a i obrazu podglądu linku: litera „A” z logo Azzura Group
 * (public/logo-azzura.svg), biała na granacie z logo. Jedno miejsce na kształt i kolory.
 */
export const BRAND_NAVY = "#082d49";
export const BRAND_BLUE = "#027dc7";
export const BRAND_ICE = "#e0f1fe";
/** Granat dolnej części nagłówka strony powitalnej (przejście od BRAND_NAVY). */
export const BRAND_NAVY_DEEP = "#051c2e";
/** Niebieski akcent na granacie – jak druga linia hasła na stronie powitalnej. */
export const BRAND_ACCENT_ON_NAVY = "#6cc4ff";

/** Kontur litery „A” z logo (współrzędne jak w public/logo-azzura.svg). */
const A_PATH =
  "M53.58 0.12 L46.75 6.16 L3.93 87.6 L18.45 87.5 L29.14 67.13 L36.97 67.24 L41.06 63.8 L32.61 59.11 L51.25 23.06 L86.96 87.54 L98.95 87.52 L100.7 85.44 L100.46 85.1 Z";

/** Kwadratowa ikona: granatowe tło z zaokrąglonymi rogami, biała litera i jasnoniebieska kreska (akcent na granacie). */
export function brandMarkSvg(rounded = true) {
  const rx = rounded ? 28 : 0;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><rect width="128" height="128" rx="${rx}" fill="${BRAND_NAVY}"/><path transform="translate(22.4 22) scale(0.8)" d="${A_PATH}" fill="#ffffff"/><rect x="40" y="99" width="48" height="6" rx="3" fill="${BRAND_ACCENT_ON_NAVY}"/></svg>`;
}

/** Ten sam znak jako adres data: do <img> w ImageResponse. */
export function brandMarkDataUri(rounded = true) {
  return `data:image/svg+xml;base64,${Buffer.from(brandMarkSvg(rounded)).toString("base64")}`;
}
