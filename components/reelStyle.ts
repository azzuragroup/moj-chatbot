import { Montserrat, Playfair_Display } from "next/font/google";
import { reelLength, type Color, type ContentPost, type Reel, type Scene } from "@/lib/contentPlanCore";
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

type Palette = { nazwa: string; probka: [string, string] };
type WoodColors = Palette & { bg: string; paper: string; ink: string };
type TechColors = Palette & { accent: string; night: string; nightTop: string; light: string };

const WOOD: Record<Color, WoodColors> = {
  firmowe: { nazwa: "Firmowe", probka: ["#1b1512", "#ecd0a0"], bg: "#1b1512", paper: "#efe6d8", ink: "#ecd0a0" },
  lagodne: { nazwa: "Jasne drewno", probka: ["#5e4736", "#f3dfc0"], bg: "#5e4736", paper: "#f6efe4", ink: "#f3dfc0" },
  glebokie: { nazwa: "Las", probka: ["#1f2b24", "#d3dfc8"], bg: "#1f2b24", paper: "#e6ebe3", ink: "#d3dfc8" },
  stonowane: { nazwa: "Grafit", probka: ["#23272b", "#d5dde3"], bg: "#23272b", paper: "#eceeef", ink: "#d5dde3" },
};
// Na wszystkich tłach stoi białe logo i biały napis, dlatego każde jest ciemne.
const TECH: Record<Color, TechColors> = {
  firmowe: { nazwa: "Firmowe", probka: ["#1a1a1a", "#2f7bc4"], accent: "#2f7bc4", night: "#1a1a1a", nightTop: "#2a2a2a", light: "#f4f4f4" },
  lagodne: { nazwa: "Błękit", probka: ["#2b4f6b", "#3d7ba3"], accent: "#3d7ba3", night: "#2b4f6b", nightTop: "#396381", light: "#eaf2f8" },
  glebokie: { nazwa: "Granat", probka: ["#0b2a4a", "#2f7bc4"], accent: "#2f7bc4", night: "#0b2a4a", nightTop: "#143c66", light: "#eef3f8" },
  stonowane: { nazwa: "Stal", probka: ["#37424d", "#587b96"], accent: "#587b96", night: "#37424d", nightTop: "#475460", light: "#eef1f4" },
};
export const paletteOf = (look: Look): Record<Color, Palette> => (look === "dragonwood" ? WOOD : TECH);

/** Styl jak na profilach firmy: Dragonwood spokojnie i kursywą, Azzura Group jak strona azzuragroup.com. Kolory i wielkość napisów wybiera osoba. */
export function reelStyle(look: Look, { kolor = "firmowe", drobne }: Pick<Reel, "kolor" | "drobne"> = {}): ReelStyle {
  const scale = drobne ? 0.75 : 1;
  if (look === "dragonwood") {
    const { bg, paper, ink } = WOOD[kolor];
    return { big: `600 SIZE ${montserrat.style.fontFamily}`, small: `italic 400 SIZE ${playfair.style.fontFamily}`, upper: true, smallColor: ink, spacing: "5px", bg, paper, ink, scale };
  }
  const { accent, night, nightTop, light } = TECH[kolor];
  const manrope = getComputedStyle(document.body).getPropertyValue("--font-manrope") || "sans-serif";
  return { big: `800 SIZE ${manrope}`, small: `700 SIZE ${manrope}`, upper: false, smallColor: "#fff", spacing: "-1px", box: accent, bg: night, paper: light, ink: "#fff", tech: { accent, night, nightTop, light }, scale };
}

/** Wczytuje kroje z polskimi literami, zanim cokolwiek narysujemy. */
export function loadFonts(style: ReelStyle, sceny: Scene[]) {
  const letters = sceny.map((s) => s.duzy + s.maly).join("") + "ąćęłńóśźżĄĆĘŁŃÓŚŹŻ";
  return Promise.all([style.big, style.small].map((f) => document.fonts.load(f.replace("SIZE", "80px"), letters)));
}

/** Sekunda, w której widać już napisy wybranej sceny. */
export const firstMoment = (sceny: Scene[], index: number) => reelLength(sceny.slice(0, index)) + Math.min(1.8, (sceny[index]?.sekundy ?? 1) * 0.6);
