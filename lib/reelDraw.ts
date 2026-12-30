import { reelLength, sceneAt, type Effect, type Reel, type Scene } from "./contentPlanCore";

/**
 * Rysowanie rolki 9:16 w przeglądarce. Ta sama funkcja rysuje podgląd i nagrywany film,
 * więc film wygląda dokładnie tak jak podgląd.
 */
export const REEL_W = 1080;
export const REEL_H = 1920;
const FADE = 0.4;

export type ReelStyle = { big: string; small: string; upper: boolean; smallColor: string; spacing: string; /** Tło plakatu i ramki oraz jasne tło pod literami ze zdjęcia. */ bg: string; paper: string; ink: string; /** Wygląd strony azzuragroup.com: grafit, biel, niebieski i logo. */ tech?: { accent: string; night: string; nightTop: string; light: string }; /** Mnożnik wielkości dużych napisów. */ scale?: number; /** Kolor ramki pod małym napisem (styl Azzura Group). */ box?: string; /** Kolory napisów w zależności od tego, na czym stoją. */ text: { photo: string; dark: string; light: string; accent: string; muted: string; soft: string } };

/** Czy kolor #rrggbb jest jasny, czyli potrzebuje ciemnych napisów. */
export const isLight = (hex: string) => [1, 3, 5].reduce((sum, i, n) => sum + parseInt(hex.slice(i, i + 2), 16) * [0.299, 0.587, 0.114][n], 0) > 160;
export type ReelAsset = HTMLImageElement | HTMLVideoElement;

export const sizeOf = (a: ReelAsset) =>
  a instanceof HTMLVideoElement ? { w: a.videoWidth, h: a.videoHeight, ready: a.readyState >= 2 } : { w: a.naturalWidth, h: a.naturalHeight, ready: a.complete && a.naturalWidth > 0 };

function place(ctx: CanvasRenderingContext2D, a: ReelAsset, scale: number, whole: boolean) {
  const { w, h } = sizeOf(a);
  const k = (whole ? Math.min(REEL_W / w, REEL_H / h) : Math.max(REEL_W / w, REEL_H / h)) * scale;
  ctx.drawImage(a, (REEL_W - w * k) / 2, (REEL_H - h * k) / 2, w * k, h * k);
}

const clamp = (v: number) => Math.min(1, Math.max(0, v));
/** Ruch, który szybko rusza i miękko staje. */
const ease = (v: number) => 1 - (1 - clamp(v)) ** 3;

/** Zdjęcie wypełnia prostokąt. `pan` od -1 do 1 przesuwa kadr w bok. */
export function cover(ctx: CanvasRenderingContext2D, a: ReelAsset, x: number, y: number, bw: number, bh: number, scale = 1, pan = 0) {
  const { w, h } = sizeOf(a);
  const k = Math.max(bw / w, bh / h) * scale;
  const sw = bw / k;
  const sh = bh / k;
  ctx.drawImage(a, ((w - sw) * (1 + pan)) / 2, (h - sh) / 2, sw, sh, x, y, bw, bh);
}

/** Największy rozmiar liter, przy którym napis mieści się w liniach i szerokości. */
export function fit(ctx: CanvasRenderingContext2D, text: string, font: string, max: number, lines: number, from: number) {
  let out: string[] = [];
  let size = from;
  for (; size >= 56; size -= 8) {
    ctx.font = font.replace("SIZE", `${size}px`);
    out = wrap(ctx, text, max);
    if (out.length <= lines && out.every((l) => ctx.measureText(l).width <= max)) break;
  }
  return { size: Math.max(size, 56), lines: out };
}

/** Liczby w napisie rosną od zera, np. „36 płyt”. Numery „1.” i symbole „H1” zostają. */
function countUp(text: string, t: number) {
  if (t >= 1) return text;
  return text.replace(/(?<![\p{L}\d,.])(?!20\d\d\b)\d{2,4}(?![\d.,]*\d|\.)/gu, (n) => String(Math.round(Number(n) * ease(t))).padStart(n.length, "\u2007"));
}

export const upper = (text: string, style: ReelStyle) => (style.upper ? text.toLocaleUpperCase("pl") : text);

/** Kolor #rrggbb z podaną widocznością. */
const clear = (hex: string, alpha: number) => `rgba(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(",")},${alpha})`;

export type Tech = NonNullable<ReelStyle["tech"]>;
type Place = { first: boolean; last: boolean };

let logo: HTMLImageElement | null = null;
/** Logo Azzura Group w rogu, jak na stronie. Rolka czeka na nie razem z krojami pisma. */
export async function loadLogo() {
  if (!logo) {
    logo = new Image();
    logo.src = "/logo-azzura.svg";
  }
  await logo.decode().catch(() => undefined);
}

/** Logo jest białe, więc na jasnym tle (`under`) dostaje ciemne pole. */
export function drawLogo(ctx: CanvasRenderingContext2D, x: number, y: number, h: number, under?: string) {
  if (!logo?.naturalWidth) return;
  const w = (h * logo.naturalWidth) / logo.naturalHeight;
  if (under && isLight(under)) {
    ctx.save();
    ctx.fillStyle = "#1a1a1a";
    ctx.beginPath();
    ctx.roundRect(x - 18, y - 12, w + 36, h + 24, 12);
    ctx.fill();
    ctx.restore();
  }
  ctx.drawImage(logo, x, y, w, h);
}
const brand = (ctx: CanvasRenderingContext2D, under?: string) => drawLogo(ctx, 70, 110, 150, under);

function dark(ctx: CanvasRenderingContext2D, tech: Tech) {
  const g = ctx.createLinearGradient(0, 0, 0, REEL_H);
  g.addColorStop(0, tech.nightTop);
  g.addColorStop(0.5, tech.night);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, REEL_W, REEL_H);
}

/** Szkielet domu ze strony azzuragroup.com jako linie w przestrzeni: słupy, belki, krokwie. */
const HOUSE: [number, number, number][][] = (() => {
  const out: [number, number, number][][] = [];
  const X = [-3, -1.8, -0.6, 0.6, 1.8, 3];
  for (const z of [-2, 2]) {
    out.push([[-3.6, 0, z], [3.6, 0, z]]);
    for (const x of X) out.push([[x, 0, z], [x, 2.4, z]]);
    out.push([[-3, 1.2, z], [3, 1.2, z]], [[-3.3, 2.4, z], [3.3, 2.4, z]]);
  }
  for (const x of [-3, 3]) {
    out.push([[x, 0, -2.5], [x, 0, 2.5]], [[x, 2.4, -2], [x, 2.4, 2]], [[x, 1.2, -2], [x, 1.2, 2]]);
    for (const z of [-0.7, 0.7]) out.push([[x, 0, z], [x, 2.4 + (2 - Math.abs(z)) * 0.8, z]]);
  }
  for (const x of X) out.push([[x, 2.4, -2.3], [x, 4, 0]], [[x, 4, 0], [x, 2.4, 2.3]]);
  out.push([[-3.4, 4, 0], [3.4, 4, 0]]);
  return out;
})();

/** Dom z linii: rysuje się kreska po kresce i powoli obraca. */
export function house(ctx: CanvasRenderingContext2D, cy: number, size: number, drawn: number, turn: number, alpha: number) {
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  const at = ([x, y, z]: [number, number, number]) => {
    const rx = x * cos - z * sin;
    const rz = x * sin + z * cos;
    const k = (size * 9) / (9 + rz);
    return [REEL_W / 2 + rx * k, cy - (y - 1.6) * k + rz * k * 0.16];
  };
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = "#d8d8d8";
  ctx.lineWidth = 4;
  ctx.lineCap = "round";
  ctx.beginPath();
  HOUSE.forEach(([p, q], i) => {
    const t = ease(drawn * (HOUSE.length + 14) / 14 - i / 14);
    if (t <= 0) return;
    const [x0, y0] = at(p);
    const [x1, y1] = at(q);
    ctx.moveTo(x0, y0);
    ctx.lineTo(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t);
  });
  ctx.stroke();
  ctx.restore();
}

/** PNG w tym folderze to produkty wycięte z tła. */
const cutout = (s: Scene) => /\.png$/i.test(s.plik);

/** Produkt bez tła: cały, z cieniem. Wąską płytę pokazujemy jako rząd płyt. */
export function product(ctx: CanvasRenderingContext2D, a: ReelAsset, x: number, y: number, bw: number, bh: number, local: number) {
  const { w, h } = sizeOf(a);
  const k = Math.min(bw / w, bh / h);
  const count = w * k < bw * 0.5 ? 4 : 1;
  const gap = count > 1 ? (bw - w * k) / (count - 1) : 0;
  for (let i = 0; i < count; i++) {
    const t = ease((local - 0.15 - i * 0.12) / 0.7);
    ctx.save();
    ctx.translate(count > 1 ? x + (w * k) / 2 + i * gap : x + bw / 2, y + bh / 2 + (1 - t) * 900);
    ctx.shadowColor = "rgba(0,0,0,0.3)";
    ctx.shadowBlur = 50;
    ctx.shadowOffsetX = -14;
    ctx.shadowOffsetY = 26;
    ctx.drawImage(a, (-w * k) / 2, (-h * k) / 2, w * k, h * k);
    ctx.restore();
  }
}

/** Najważniejsza część hasła: liczba z jednostką (nie „1” z „A1”), część po dwukropku albo ostatnie słowo z „nie”. */
function accentOf(text: string) {
  const numbers = [...text.matchAll(/(?<![\p{L}\d])\d[\d.,–\u00a0×/]*(?:(?:mm|cm|m²|m|kg\/m²|kg|%|dni|płyt\p{L}*)(?![\p{L}\d]))?/gu)].map((m) => m[0].trim());
  if (numbers.length) return numbers.at(-1)!;
  const after = text.split(/: /)[1];
  if (after) return after;
  return /(?:(?:nie|bez) )?[^ ]+$/iu.exec(text.includes(" ") ? text : "")?.[0] ?? "";
}

/** Hasło słowo po słowie. Najważniejsza część stoi w niebieskim polu jak przycisk na stronie. */
export function headline(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, max: number, from: number, rows: number, color: string, tech: Tech, style: ReelStyle, local: number, count: boolean) {
  ctx.textAlign = "left";
  ctx.letterSpacing = "-4px";
  const whole = glue(text);
  let accent = glue(accentOf(whole));
  const { size, lines } = fit(ctx, whole, style.big, max - 40, rows, from * (style.scale ?? 1));
  // Gdy wyróżnienie rozeszło się na dwie linie, zostaje samo ostatnie słowo.
  if (accent && !lines.some((l) => l.includes(accent))) accent = lines.at(-1)!.split(/[ \u00a0]/).at(-1)!;
  const lh = size * 1.16;
  let n = 0;
  lines.forEach((line, i) => {
    const base = y + i * lh + size * 0.86;
    // Pole pod całym wyróżnieniem albo pod jego częścią w tej linii.
    const parts = accent && line.includes(accent) ? [line.slice(0, line.indexOf(accent)), accent, line.slice(line.indexOf(accent) + accent.length)] : ["", "", line];
    let cx = x;
    parts.forEach((part, k) => {
      if (!part) return;
      const mark = k === 1;
      for (const word of mark ? [part] : part.split(/(?<= )/)) {
        const t = ease((local - 0.1 - n++ * 0.09) / 0.28);
        ctx.font = style.big.replace("SIZE", `${size}px`);
        const w = ctx.measureText(word).width;
        const lead = mark && cx > x ? 10 : 0;
        ctx.save();
        ctx.globalAlpha = t;
        // Słowo wskakuje: trochę za duże i od razu na miejsce.
        ctx.translate(cx + lead + w / 2, base - size * 0.35);
        ctx.scale(1.35 - 0.35 * t, 1.35 - 0.35 * t);
        if (mark) {
          ctx.fillStyle = tech.accent;
          ctx.beginPath();
          ctx.roundRect(-w / 2 - 22, -size * 0.55, w + 44, size * 1.1, 10);
          ctx.fill();
        }
        ctx.fillStyle = mark ? style.text.accent : color;
        ctx.fillText(count ? countUp(word, (local - 0.2) / 0.9) : word, -w / 2, size * 0.35);
        ctx.restore();
        cx += w + (mark ? 32 + lead : 0);
      }
    });
  });
  return y + lines.length * lh;
}

/** Druga linia. W ostatniej scenie to przycisk jak „Zapytaj o ofertę” na stronie. */
export function subline(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color: string, tech: Tech, style: ReelStyle, local: number, button: boolean) {
  if (!text.trim()) return y;
  const t = clamp((local - 0.55) / 0.3);
  ctx.save();
  ctx.textAlign = "left";
  ctx.letterSpacing = "-1px";
  ctx.font = style.small.replace("SIZE", "54px");
  ctx.globalAlpha = t;
  const lines = wrap(ctx, text, REEL_W - 2 * x - (button ? 90 : 0));
  if (button) {
    const w = Math.max(...lines.map((l) => ctx.measureText(l).width)) + 96;
    const pulse = 1 + 0.025 * Math.max(0, Math.sin((local - 1) * 4));
    ctx.translate(x + w / 2, y + 20 + (lines.length * 68 + 56) / 2);
    ctx.scale(pulse, pulse);
    ctx.fillStyle = tech.accent;
    ctx.beginPath();
    ctx.roundRect(-w / 2, -(lines.length * 68 + 56) / 2, w, lines.length * 68 + 56, 10);
    ctx.fill();
    ctx.fillStyle = style.text.accent;
    ctx.textAlign = "center";
    lines.forEach((l, i) => ctx.fillText(l, 0, -(lines.length * 68) / 2 + 52 + i * 68));
  } else {
    ctx.fillStyle = color;
    lines.forEach((l, i) => ctx.fillText(l, x, y + 62 + i * 68));
  }
  ctx.restore();
  return y + lines.length * 68 + (button ? 90 : 30);
}

/** Plakat: grafit jak góra strony, hasło i zdjęcie. Pierwsza scena ma trzy różne otwarcia: rysunek domu, zdjęcie na całym ekranie albo niebieski ekran. */
function techPoster(ctx: CanvasRenderingContext2D, s: Scene, a: ReelAsset, local: number, style: ReelStyle, tech: Tech, place: Place) {
  dark(ctx, tech);
  const top = 820;
  const kind = [...s.duzy].reduce((n, c) => n + c.charCodeAt(0), 0) % 3;
  const full = place.first && kind === 1 && !cutout(s);
  const blue = place.first && kind === 2;
  const start = place.first && !full ? 0.75 : 0;
  if (place.first && !full && !blue && local < 1.5) house(ctx, 1400, 135, clamp(local / 0.7), 0.5 + local * 0.25, 1);
  const t = ease((local - start) / 0.6);
  if (full) {
    // Zdjęcie na całym ekranie zjeżdża w dół i robi miejsce na hasło.
    const y = top * ease((local - 0.7) / 0.5);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, y, REEL_W, REEL_H - y);
    ctx.clip();
    cover(ctx, a, 0, y, REEL_W, REEL_H - y, 1.3 - 0.3 * ease(local / 1.2));
    ctx.fillStyle = clear(tech.night, 0.6 * (1 - ease((local - 0.7) / 0.5)));
    ctx.fillRect(0, y, REEL_W, REEL_H - y);
    const g = ctx.createLinearGradient(0, y, 0, y + 300);
    g.addColorStop(0, tech.night);
    g.addColorStop(1, clear(tech.night, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, y, REEL_W, 300);
    ctx.restore();
  } else if (cutout(s)) {
    if (!place.first) house(ctx, 1400, 135, 1, 0.5 + local * 0.12, 0.22);
    product(ctx, a, 80, 960, REEL_W - 160, 640, local - start);
  } else if (t > 0) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, REEL_H - (REEL_H - top) * t, REEL_W, REEL_H - top);
    ctx.clip();
    cover(ctx, a, 0, top, REEL_W, REEL_H - top, 1.14 - 0.14 * ease(local / 3));
    const g = ctx.createLinearGradient(0, top, 0, top + 300);
    g.addColorStop(0, tech.night);
    g.addColorStop(1, clear(tech.night, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, top, REEL_W, 300);
    ctx.restore();
    if (t < 1) {
      ctx.fillStyle = tech.accent;
      ctx.fillRect(0, REEL_H - (REEL_H - top) * t - 6, REEL_W, 12);
    }
  }
  if (blue) {
    ctx.fillStyle = tech.accent;
    ctx.fillRect(0, 0, REEL_W, REEL_H * (1 - ease((local - 0.8) / 0.35)));
  }
  brand(ctx, tech.night);
  const y = headline(ctx, s.duzy, 70, 320, REEL_W - 140, 190, s.maly.length > 34 || place.last ? 2 : 3, style.text.dark, blue && local < 0.95 ? { ...tech, accent: tech.night } : tech, style, local, true);
  subline(ctx, s.maly, 70, y + 8, style.text.soft, tech, style, local, place.last);
}

/** Karta produktu ze strony: jasne tło, niebieska etykieta, biała karta ze zdjęciem. */
function techCard(ctx: CanvasRenderingContext2D, s: Scene, a: ReelAsset, local: number, style: ReelStyle, tech: Tech, place: Place) {
  ctx.fillStyle = tech.light;
  ctx.fillRect(0, 0, REEL_W, REEL_H);
  ctx.fillStyle = tech.night;
  ctx.fillRect(0, 0, REEL_W, 290);
  brand(ctx, tech.night);
  const y = headline(ctx, s.duzy, 70, 360, REEL_W - 140, 150, 2, style.text.light, tech, style, local, false);
  const from = subline(ctx, s.maly, 70, y, style.text.muted, tech, style, local, place.last) + 40;
  const t = ease(local / 0.5);
  const x = 60;
  const bw = REEL_W - 120;
  const bh = 1600 - from;
  ctx.save();
  ctx.translate(0, (1 - t) * 500);
  ctx.shadowColor = "rgba(0,0,0,0.16)";
  ctx.shadowBlur = 40;
  ctx.shadowOffsetY = 16;
  ctx.fillStyle = "#fff";
  ctx.beginPath();
  ctx.roundRect(x, from, bw, bh, 14);
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.clip();
  if (cutout(s)) {
    const g = ctx.createLinearGradient(x, from, x + bw, from + bh);
    g.addColorStop(0, "#d4d4d8");
    g.addColorStop(1, tech.light);
    ctx.fillStyle = g;
    ctx.fillRect(x, from, bw, bh);
    product(ctx, a, x + 60, from + 50, bw - 120, bh - 100, local);
  } else {
    cover(ctx, a, x, from, bw, bh, 1 + 0.02 * local);
  }
  ctx.restore();
}

/** Napis na zdjęciu: grafitowe pola zamiast mgły, żeby dało się przeczytać w sekundę. */
function techCaptions(ctx: CanvasRenderingContext2D, s: Scene, where: Reel["napisy"], style: ReelStyle, tech: Tech, local: number) {
  if (!s.duzy.trim() && !s.maly.trim()) return;
  ctx.save();
  ctx.textAlign = "left";
  ctx.letterSpacing = "-3px";
  const big = s.duzy.trim() ? fit(ctx, s.duzy, style.big, REEL_W - 220, 3, 124 * (style.scale ?? 1)) : { size: 0, lines: [] as string[] };
  const lh = big.size * 1.3;
  ctx.font = style.small.replace("SIZE", "56px");
  ctx.letterSpacing = "-1px";
  const under = wrap(ctx, s.maly, REEL_W - 260);
  const height = big.lines.length * lh + under.length * 92;
  let y = where === "gora" ? 320 : where === "srodek" ? (REEL_H - height) / 2 : REEL_H - 560 - height;
  big.lines.forEach((l, i) => {
    const t = ease((local - i * 0.12) / 0.3);
    ctx.font = style.big.replace("SIZE", `${big.size}px`);
    ctx.letterSpacing = "-3px";
    const w = ctx.measureText(l).width;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, y - 4, (w + 150) * t, lh + 8);
    ctx.clip();
    ctx.fillStyle = tech.night;
    ctx.fillRect(60, y, w + 60, lh + 1);
    ctx.fillStyle = style.text.dark;
    ctx.fillText(l, 90, y + big.size * 0.98);
    ctx.restore();
    y += lh;
  });
  ctx.font = style.small.replace("SIZE", "56px");
  ctx.letterSpacing = "-1px";
  under.forEach((l, i) => {
    const t = ease((local - 0.35 - i * 0.1) / 0.3);
    const w = ctx.measureText(l).width;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, y - 2, (w + 150) * t, 96);
    ctx.clip();
    ctx.fillStyle = tech.accent;
    ctx.fillRect(60, y, w + 60, 93);
    ctx.fillStyle = style.text.accent;
    ctx.fillText(l, 90, y + 65);
    ctx.restore();
    y += 92;
  });
  ctx.restore();
}

/** Plakat: wielki napis na kolorze, pod nim zdjęcie wjeżdża od dołu. */
function poster(ctx: CanvasRenderingContext2D, s: Scene, a: ReelAsset, local: number, style: ReelStyle) {
  ctx.fillStyle = style.bg;
  ctx.fillRect(0, 0, REEL_W, REEL_H);
  const top = 960 + (REEL_H - 960) * (1 - ease(local / 0.7));
  if (top < REEL_H) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, top, REEL_W, REEL_H - top);
    ctx.clip();
    cover(ctx, a, 0, top, REEL_W, 960, 1.15 - 0.15 * ease(local / 2));
    ctx.restore();
  }
  ctx.textAlign = "left";
  ctx.letterSpacing = "0px";
  const big = fit(ctx, upper(s.duzy, style), style.big, REEL_W - 160, 3, 210 * (style.scale ?? 1));
  const small = style.small.replace("SIZE", "60px");
  ctx.save();
  ctx.font = small;
  const under = wrap(ctx, s.maly, REEL_W - 160);
  ctx.restore();
  const lh = big.size * 1.08;
  let y = 890 - under.length * 76 - (under.length ? 24 : 0) - big.lines.length * lh;
  ctx.fillStyle = style.text.dark;
  for (const [i, line] of big.lines.entries()) {
    const t = ease((local - 0.15 - i * 0.12) / 0.5);
    ctx.save();
    // Linia wysuwa się zza swojej krawędzi.
    ctx.beginPath();
    ctx.rect(0, y - big.size * 0.12, REEL_W, lh + big.size * 0.14);
    ctx.clip();
    ctx.fillText(countUp(line, (local - 0.2) / 1), 80, y + big.size * 0.84 + (1 - t) * lh);
    ctx.restore();
    y += lh;
  }
  ctx.font = small;
  ctx.fillStyle = style.text.soft;
  ctx.globalAlpha = clamp((local - 0.5) / 0.4);
  under.forEach((l, i) => ctx.fillText(l, 80, y + 24 + 56 + i * 76));
  ctx.globalAlpha = 1;
}

/** Zdjęcie widać tylko w literach powtórzonego słowa. Rzędy jadą w przeciwne strony. */
function letters(ctx: CanvasRenderingContext2D, s: Scene, a: ReelAsset, local: number, style: ReelStyle) {
  const layer = document.createElement("canvas");
  layer.width = REEL_W;
  layer.height = REEL_H;
  const c = layer.getContext("2d")!;
  const word = upper(s.duzy.trim(), style);
  c.textAlign = "center";
  const { size } = fit(c, word, style.big, REEL_W - 90, 1, 620);
  c.font = style.big.replace("SIZE", `${size}px`);
  // Ogonki i kreski („DĄB”, „ŚWIERK”) potrzebują większego odstępu między rzędami.
  const step = size * (/[ĄĘĆŃÓŚŹŻgjpqyąęćńóśźż]/.test(word) ? 1.04 : 0.86);
  const rows = Math.max(1, Math.min(7, Math.floor(1180 / step)));
  const from = 860 - (rows * step) / 2;
  for (let i = 0; i < rows; i++) {
    const t = ease((local - i * 0.08) / 0.6);
    c.globalAlpha = t;
    c.fillText(word, REEL_W / 2 + (i % 2 ? 1 : -1) * (1 - t) * 700, from + i * step + size * 0.79);
  }
  c.globalAlpha = 1;
  c.globalCompositeOperation = "source-in";
  cover(c, a, 0, 0, REEL_W, REEL_H, 1 + 0.04 * local);
  if (style.tech) {
    dark(ctx, style.tech);
    house(ctx, 1000, 150, 1, 0.5 + local * 0.15, 0.13);
    brand(ctx, style.tech.night);
  }
  else {
    ctx.fillStyle = style.paper;
    ctx.fillRect(0, 0, REEL_W, REEL_H);
  }
  ctx.drawImage(layer, 0, 0);
  ctx.textAlign = "center";
  ctx.letterSpacing = "0px";
  ctx.font = style.small.replace("SIZE", "64px");
  ctx.fillStyle = style.tech ? style.text.dark : style.text.light;
  ctx.globalAlpha = clamp((local - 0.5) / 0.4);
  wrap(ctx, s.maly, REEL_W - 160).forEach((l, i) => ctx.fillText(l, REEL_W / 2, from + rows * step + 100 + i * 80));
  ctx.globalAlpha = 1;
}

/** Całe zdjęcie w ramce na kolorze firmy, lekko obrócone, napis nad nim. */
function framed(ctx: CanvasRenderingContext2D, s: Scene, a: ReelAsset, local: number, style: ReelStyle) {
  ctx.fillStyle = style.paper;
  ctx.fillRect(0, 0, REEL_W, REEL_H);
  ctx.textAlign = "center";
  ctx.letterSpacing = "0px";
  const big = fit(ctx, upper(s.duzy, style), style.big, REEL_W - 160, 2, 150 * (style.scale ?? 1));
  const lh = big.size * 1.1;
  ctx.fillStyle = style.text.light;
  ctx.globalAlpha = clamp(local / 0.4);
  big.lines.forEach((l, i) => ctx.fillText(l, REEL_W / 2, 270 + big.size * 0.84 + i * lh));
  ctx.font = style.small.replace("SIZE", "56px");
  const y = 270 + big.lines.length * lh + 20;
  const under = wrap(ctx, s.maly, REEL_W - 160);
  under.forEach((l, i) => ctx.fillText(l, REEL_W / 2, y + 50 + i * 70));
  ctx.globalAlpha = 1;
  const top = y + under.length * 70 + 60;
  const { w, h } = sizeOf(a);
  // Bardzo szerokie albo wysokie zdjęcie przycinamy do proporcji, które w ramce dobrze wyglądają.
  const ratio = Math.min(1.5, Math.max(0.75, w / h));
  const bh = Math.min(1500 - top, 900 / ratio);
  const bw = bh * ratio;
  const t = ease(local / 0.7);
  ctx.save();
  ctx.translate(REEL_W / 2, (top + 1500) / 2 + (1 - t) * 900);
  ctx.rotate(((1 - t) * 14 - 2.5 + 0.5 * local) * (Math.PI / 180));
  ctx.shadowColor = "rgba(0,0,0,0.35)";
  ctx.shadowBlur = 50;
  ctx.shadowOffsetY = 22;
  ctx.fillStyle = "#fff";
  ctx.fillRect(-bw / 2 - 26, -bh / 2 - 26, bw + 52, bh + 52);
  ctx.shadowColor = "transparent";
  cover(ctx, a, -bw / 2, -bh / 2, bw, bh);
  ctx.restore();
}

const PLANKS = 6;
/** Czas odsłaniania sceny, gdy pod spodem widać jeszcze poprzednią. */
const REVEAL: Partial<Record<Effect, number>> = { deski: 1.1, suwak: 1 };

/** Liczba i jednostka trzymają się razem: „12 × 9 m”, „1200 × 2400 mm”. */
const glue = (text: string) =>
  text.replace(/(?<=\d) (?=(?:mm|cm|m²|m|kg|kg\/m²|płyt\p{L}*|dni|lub \d+ mm|×)(?![\p{L}\d]))/gu, "\u00a0").replace(/× (?=\d)/g, "×\u00a0").replace(/(?<=(?:^|[ \u00a0])(?:[aiouwz]|na|do|to|od|po|ze|we)) /giu, "\u00a0").replace(/^(\d\.) /, "$1\u00a0");

export function wrap(ctx: CanvasRenderingContext2D, text: string, max: number) {
  const lines: string[] = [];
  for (const word of glue(text).split(/[ \n]+/).filter(Boolean)) {
    const last = lines.at(-1);
    if (last !== undefined && ctx.measureText(`${last} ${word}`).width <= max) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines;
}

function captions(ctx: CanvasRenderingContext2D, s: Scene, where: Reel["napisy"], style: ReelStyle, alpha: number) {
  const big = style.upper ? s.duzy.toLocaleUpperCase("pl") : s.duzy;
  if (!big.trim() && !s.maly.trim()) return;
  const max = REEL_W - 160;
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  // Sama cyfra albo symbol może być naprawdę duża.
  let size = (big.trim().length <= 2 ? 300 : 88) * (style.scale ?? 1);
  let bigLines: string[] = [];
  // Długi napis zmniejszamy, aż zmieści się w trzech liniach i żadne słowo nie wystaje.
  for (; size >= 48; size -= 8) {
    ctx.font = style.big.replace("SIZE", `${size}px`);
    ctx.letterSpacing = style.spacing;
    bigLines = wrap(ctx, big, max);
    if (bigLines.length <= 3 && bigLines.every((l) => ctx.measureText(l).width <= max)) break;
  }
  size = Math.max(size, 48);
  const bigFont = ctx.font;
  ctx.font = style.small.replace("SIZE", style.box ? "56px" : "60px");
  ctx.letterSpacing = "0px";
  const smallLines = wrap(ctx, s.maly, style.box ? max - 56 : max);
  const bigH = bigLines.length * size * 1.16;
  const line = style.box ? 100 : 74;
  const gap = bigLines.length && smallLines.length ? (style.box ? 26 : 18) : 0;
  const height = bigH + gap + smallLines.length * line;
  // Góra i dół omijają miejsca, które zasłaniają przyciski Instagrama i TikToka.
  const top = where === "gora" ? 330 : where === "srodek" ? (REEL_H - height) / 2 : REEL_H - 540 - height;

  ctx.globalAlpha = alpha;
  const from = Math.max(0, top - 260);
  const to = Math.min(REEL_H, top + height + 260);
  const shade = ctx.createLinearGradient(0, from, 0, to);
  shade.addColorStop(0, "rgba(8,14,22,0)");
  shade.addColorStop(0.35, "rgba(8,14,22,0.62)");
  shade.addColorStop(0.65, "rgba(8,14,22,0.62)");
  shade.addColorStop(1, "rgba(8,14,22,0)");
  ctx.fillStyle = shade;
  ctx.fillRect(0, from, REEL_W, to - from);

  ctx.fillStyle = style.text.photo;
  ctx.font = bigFont;
  ctx.letterSpacing = style.spacing;
  bigLines.forEach((l, i) => ctx.fillText(l, REEL_W / 2, top + size * 0.86 + i * size * 1.16));
  ctx.fillStyle = style.smallColor;
  ctx.font = style.small.replace("SIZE", style.box ? "56px" : "60px");
  ctx.letterSpacing = "0px";
  smallLines.forEach((l, i) => {
    const y = top + bigH + gap + i * line;
    if (style.box) {
      const w = ctx.measureText(l).width + 56;
      ctx.fillStyle = style.box;
      ctx.beginPath();
      ctx.roundRect((REEL_W - w) / 2, y, w, 90, 16);
      ctx.fill();
      ctx.fillStyle = style.smallColor;
    } else ctx.fillStyle = style.smallColor;
    ctx.fillText(l, REEL_W / 2, y + (style.box ? 65 : 54));
  });
  ctx.restore();
}

function scene(ctx: CanvasRenderingContext2D, s: Scene, asset: ReelAsset | undefined, local: number, reel: Reel, style: ReelStyle, small: HTMLCanvasElement, overPrevious = false) {
  const spot = { first: s === reel.sceny[0], last: reel.sceny.length > 1 && s === reel.sceny.at(-1) };
  const ready = asset && sizeOf(asset).ready;
  if (ready && (s.efekt === "plakat" || s.efekt === "litery" || s.efekt === "ramka")) {
    ctx.save();
    if (s.efekt === "plakat" && style.tech) techPoster(ctx, s, asset, local, style, style.tech, spot);
    else if (s.efekt === "ramka" && style.tech) techCard(ctx, s, asset, local, style, style.tech, spot);
    else if (s.efekt === "plakat") poster(ctx, s, asset, local, style);
    else if (s.efekt === "litery") letters(ctx, s, asset, local, style);
    else framed(ctx, s, asset, local, style);
    ctx.restore();
    return;
  }
  const reveal = (s.efekt && REVEAL[s.efekt]) || 0;
  // Przy odsłanianiu zostaje pod spodem poprzednia scena.
  if (!reveal || !ready || !overPrevious) {
    ctx.fillStyle = style.bg;
    ctx.fillRect(0, 0, REEL_W, REEL_H);
  }
  if (ready) {
    if (s.efekt === "deski") {
      const w = REEL_W / PLANKS;
      for (let i = 0; i < PLANKS; i++) {
        const t = ease((local - i * 0.09) / 0.6);
        if (t <= 0) continue;
        const y = (i % 2 ? 1 : -1) * (1 - t) * REEL_H;
        ctx.save();
        ctx.beginPath();
        ctx.rect(i * w, y, w + 1, REEL_H);
        ctx.clip();
        cover(ctx, asset, 0, y, REEL_W, REEL_H, 1 + 0.015 * local);
        ctx.restore();
      }
    } else if (s.efekt === "suwak") {
      const x = REEL_W * ease(local / reveal);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, x, REEL_H);
      ctx.clip();
      cover(ctx, asset, 0, 0, REEL_W, REEL_H, 1 + 0.015 * local);
      ctx.restore();
      if (x < REEL_W - 2) {
        ctx.fillStyle = "#fff";
        ctx.fillRect(x - 6, 0, 12, REEL_H);
      }
    } else if (s.efekt === "detal") {
      // Najpierw widać sam szczegół, potem całość.
      cover(ctx, asset, 0, 0, REEL_W, REEL_H, 1 + 2.2 * (1 - ease((local - 0.5) / Math.max(1, s.sekundy * 0.5))) + 0.01 * local);
    } else if (s.efekt === "przejazd") {
      const t = clamp(local / s.sekundy);
      cover(ctx, asset, 0, 0, REEL_W, REEL_H, 1.12, (t * 2 - 1) * 0.75);
    } else if (s.cale) {
      // Całe zdjęcie na rozmytym tle z tego samego zdjęcia (rysowanym najpierw na małym obrazie).
      const c = small.getContext("2d")!;
      c.setTransform(small.width / REEL_W, 0, 0, small.height / REEL_H, 0, 0);
      // Rozmycie na małym obrazie jest szybkie. Safari bez obsługi „filter” pokaże samo powiększenie.
      c.imageSmoothingQuality = "high";
      c.filter = "blur(5px)";
      place(c, asset, 1.2, false);
      c.filter = "none";
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(small, 0, 0, REEL_W, REEL_H);
      ctx.fillStyle = "rgba(8,14,22,0.45)";
      ctx.fillRect(0, 0, REEL_W, REEL_H);
      place(ctx, asset, 1, true);
    } else {
      // Zdjęcie powoli się przybliża, film gra bez zmian.
      place(ctx, asset, asset instanceof HTMLVideoElement ? 1 : 1 + 0.02 * local, false);
    }
  }
  // Napis wchodzi, gdy zdjęcie jest już widoczne.
  if (style.tech) return techCaptions(ctx, s, reel.napisy, style, style.tech, local - reveal * 0.5);
  captions(ctx, s, reel.napisy, style, clamp((local - reveal * 0.5) / FADE));
}

/** Szybkość ruchu w scenie: wejścia napisów, przejścia i przybliżenia. Długość rolki zależy tylko od czasu scen. */
const SPEED = { spokojne: 0.6, zwykle: 1, dynamiczne: 1.4 } as const;

export function drawReel(ctx: CanvasRenderingContext2D, source: Reel, assets: Map<string, ReelAsset>, seconds: number, style: ReelStyle, small: HTMLCanvasElement) {
  const speed = SPEED[source.tempo ?? "zwykle"];
  const reel = speed === 1 ? source : { ...source, sceny: source.sceny.map((s) => ({ ...s, sekundy: s.sekundy * speed })) };
  const { index, local } = sceneAt(reel.sceny, seconds * speed);
  const now = reel.sceny[index];
  if (!now) return;
  const before = reel.sceny[index - 1];
  ctx.globalAlpha = 1;
  if (before && now.efekt && local < (REVEAL[now.efekt] ?? 0)) {
    scene(ctx, before, assets.get(before.plik), before.sekundy, reel, style, small);
    scene(ctx, now, assets.get(now.plik), local, reel, style, small, true);
    return;
  }
  if (before && local < FADE) {
    scene(ctx, before, assets.get(before.plik), before.sekundy, reel, style, small);
    // Przenikanie: nowa scena rysowana osobno i nakładana z rosnącą widocznością.
    const layer = document.createElement("canvas");
    layer.width = REEL_W;
    layer.height = REEL_H;
    scene(layer.getContext("2d")!, now, assets.get(now.plik), local, reel, style, small);
    ctx.globalAlpha = local / FADE;
    ctx.drawImage(layer, 0, 0);
    ctx.globalAlpha = 1;
    return;
  }
  scene(ctx, now, assets.get(now.plik), local, reel, style, small);
}

/** Filmy w scenach: gra tylko ten z bieżącej sceny. */
export function syncVideos(reel: Reel, assets: Map<string, ReelAsset>, time: number, playing: boolean) {
  const { index, local } = sceneAt(reel.sceny, time);
  const current = assets.get(reel.sceny[index]?.plik ?? "");
  for (const a of new Set(assets.values())) {
    if (!(a instanceof HTMLVideoElement)) continue;
    if (a !== current) {
      a.pause();
      continue;
    }
    const target = a.duration ? local % a.duration : local;
    if (!playing) {
      a.pause();
      if (Math.abs(a.currentTime - target) > 0.05) a.currentTime = target;
    } else {
      if (a.paused || Math.abs(a.currentTime - target) > 0.6) a.currentTime = target;
      if (a.paused) a.play().catch(() => {});
    }
  }
}

/** Nagrywa całą rolkę w czasie rzeczywistym. `frame` rysuje klatkę dla podanej sekundy. */
export async function recordReel(canvas: HTMLCanvasElement, reel: Reel, frame: (time: number) => void, onTime: (time: number) => void, signal: AbortSignal): Promise<Blob> {
  const type = ["video/mp4;codecs=avc1.640028", "video/mp4", "video/webm;codecs=vp9", "video/webm"].find((t) => MediaRecorder.isTypeSupported(t));
  if (!type) throw new Error("Ta przeglądarka nie umie zapisać filmu. Otwórz Planer w Chrome.");
  const total = reelLength(reel.sceny);
  frame(0);
  const stream = canvas.captureStream(30);
  const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 12_000_000 });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const stopped = new Promise<void>((resolve) => (recorder.onstop = () => resolve()));
  recorder.start(1000);
  try {
    await new Promise<void>((resolve, reject) => {
      const start = performance.now();
      let last = start;
      const tick = (now: number) => {
        if (signal.aborted) return reject(new Error("Przerwano robienie filmu."));
        // Zasłonięte albo schowane okno przestaje rysować, więc film miałby dziury.
        if (now - last > 1500) return reject(new Error("Okno było schowane i film się urwał. Zostaw Planer na wierzchu i spróbuj ponownie."));
        last = now;
        const t = Math.max(0, now - start) / 1000;
        if (t >= total) return resolve();
        frame(t);
        onTime(t);
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  } finally {
    recorder.stop();
    await stopped;
    stream.getTracks().forEach((t) => t.stop());
  }
  return new Blob(chunks, { type: type.split(";")[0] });
}
