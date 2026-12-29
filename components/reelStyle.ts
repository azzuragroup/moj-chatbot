import { Montserrat, Playfair_Display } from "next/font/google";
import { reelLength, type ContentPost, type Scene } from "@/lib/contentPlanCore";
import type { ReelStyle } from "@/lib/reelDraw";

// Kroje z filmów Dragonwood. Wczytują się dopiero przy rolce.
const montserrat = Montserrat({ subsets: ["latin", "latin-ext"], weight: "600", preload: false });
const playfair = Playfair_Display({ subsets: ["latin", "latin-ext"], weight: "400", style: "italic", preload: false });

export type Look = "dragonwood" | "azzura";

/** Na Instagramie o wyglądzie decyduje profil, w innych kanałach treść posta. */
export function lookOf(p: Pick<ContentPost, "kanal" | "konto" | "tytul" | "tekst">): Look {
  const wood = p.kanal === "instagram" ? /dragonwood/i.test(p.konto) : /dragonwood|opalan/i.test(`${p.konto} ${p.tytul}`) || (/dragonwood/i.test(p.tekst) && !/boardex|fibrex|thermofloor/i.test(p.tekst));
  return wood ? "dragonwood" : "azzura";
}

/** Styl jak na profilach firmy: Dragonwood spokojnie i kursywą, Azzura Group jak strona azzuragroup.com. */
export function reelStyle(look: Look): ReelStyle {
  if (look === "dragonwood") {
    return { big: `600 SIZE ${montserrat.style.fontFamily}`, small: `italic 400 SIZE ${playfair.style.fontFamily}`, upper: true, smallColor: "#ecd0a0", spacing: "5px", bg: "#1b1512", paper: "#efe6d8", ink: "#ecd0a0" };
  }
  const manrope = getComputedStyle(document.body).getPropertyValue("--font-manrope") || "sans-serif";
  return { big: `800 SIZE ${manrope}`, small: `700 SIZE ${manrope}`, upper: false, smallColor: "#fff", spacing: "-1px", box: "#2f7bc4", bg: "#1a1a1a", paper: "#f4f4f4", ink: "#fff", tech: { accent: "#2f7bc4" } };
}

/** Wczytuje kroje z polskimi literami, zanim cokolwiek narysujemy. */
export function loadFonts(style: ReelStyle, sceny: Scene[]) {
  const letters = sceny.map((s) => s.duzy + s.maly).join("") + "ąćęłńóśźżĄĆĘŁŃÓŚŹŻ";
  return Promise.all([style.big, style.small].map((f) => document.fonts.load(f.replace("SIZE", "80px"), letters)));
}

/** Sekunda, w której widać już napisy wybranej sceny. */
export const firstMoment = (sceny: Scene[], index: number) => reelLength(sceny.slice(0, index)) + Math.min(1.8, (sceny[index]?.sekundy ?? 1) * 0.6);
