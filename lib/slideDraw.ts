import type { Reel, Scene } from "./contentPlanCore";
import { cover, drawLogo, fit, headline, house, product, sizeOf, subline, upper, wrap, type ReelAsset, type ReelStyle, type Tech } from "./reelDraw";

/**
 * Plansze posta i karuzeli 4:5 (1080 × 1350). Te same zdjęcia i napisy co w rolce, ale ułożone jako grafika, bez ruchu.
 * Podgląd i zapisany plik rysuje ta sama funkcja.
 */
export const SLIDE_W = 1080;
export const SLIDE_H = 1350;
const STILL = 99; // chwila, w której wszystkie animacje napisów są już skończone

export type SlideSpot = { index: number; count: number };
const cutout = (s: Scene) => /\.png$/i.test(s.plik);

/** Numer planszy i strzałka „dalej”. Tylko w karuzeli. */
function guide(ctx: CanvasRenderingContext2D, { index, count }: SlideSpot, style: ReelStyle, onDark: boolean, onPhoto: boolean) {
  if (count < 2) return;
  ctx.save();
  ctx.font = style.tech ? style.small.replace("SIZE", "40px") : `600 40px ${style.big.split("SIZE ")[1]}`;
  ctx.letterSpacing = "0px";
  ctx.textAlign = "center";
  const label = `${index + 1}/${count}`;
  const w = ctx.measureText(label).width + 44;
  if (onPhoto) {
    ctx.fillStyle = style.tech ? style.tech.night : "rgba(27,21,18,0.7)";
    ctx.beginPath();
    ctx.roundRect(SLIDE_W - 60 - w, 62, w, 66, style.tech ? 8 : 33);
    ctx.fill();
  }
  ctx.fillStyle = onPhoto ? (style.tech ? style.text.dark : "#fff") : onDark ? style.text.dark : style.text.light;
  ctx.fillText(label, SLIDE_W - 60 - w / 2, 109);
  if (index < count - 1) {
    const x = SLIDE_W - 110;
    const y = SLIDE_H - 110;
    ctx.fillStyle = style.tech ? style.tech.accent : style.ink;
    ctx.beginPath();
    if (style.tech) ctx.roundRect(x - 50, y - 50, 100, 100, 10);
    else ctx.arc(x, y, 48, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = style.tech ? style.text.accent : style.bg;
    ctx.lineWidth = 7;
    ctx.lineCap = ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(x - 22, y);
    ctx.lineTo(x + 22, y);
    ctx.moveTo(x + 4, y - 18);
    ctx.lineTo(x + 22, y);
    ctx.lineTo(x + 4, y + 18);
    ctx.stroke();
  }
  ctx.restore();
}

function night(ctx: CanvasRenderingContext2D, tech: Tech) {
  const g = ctx.createLinearGradient(0, 0, 0, SLIDE_H);
  g.addColorStop(0, tech.nightTop);
  g.addColorStop(0.5, tech.night);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, SLIDE_W, SLIDE_H);
}

/** Słowo wypełnione zdjęciem, powtórzone w rzędach. */
function word(ctx: CanvasRenderingContext2D, s: Scene, a: ReelAsset, style: ReelStyle) {
  if (style.tech) {
    night(ctx, style.tech);
    house(ctx, 760, 150, 1, 0.7, 0.13);
    drawLogo(ctx, 70, 60, 120, style.tech.night);
  } else {
    ctx.fillStyle = style.paper;
    ctx.fillRect(0, 0, SLIDE_W, SLIDE_H);
  }
  const layer = document.createElement("canvas");
  layer.width = SLIDE_W;
  layer.height = SLIDE_H;
  const c = layer.getContext("2d")!;
  const text = upper(s.duzy.trim(), style);
  c.textAlign = "center";
  const { size } = fit(c, text, style.big, SLIDE_W - 120, 1, 520);
  c.font = style.big.replace("SIZE", `${size}px`);
  const step = size * (/[ĄĘĆŃÓŚŹŻgjpqyąęćńóśźż]/.test(text) ? 1.04 : 0.86);
  const rows = Math.max(1, Math.min(5, Math.floor(860 / step)));
  const from = 660 - (rows * step) / 2;
  for (let i = 0; i < rows; i++) c.fillText(text, SLIDE_W / 2, from + i * step + size * 0.79);
  c.globalCompositeOperation = "source-in";
  cover(c, a, 0, 0, SLIDE_W, SLIDE_H);
  ctx.drawImage(layer, 0, 0);
  ctx.textAlign = "center";
  ctx.letterSpacing = "0px";
  ctx.font = style.small.replace("SIZE", "56px");
  ctx.fillStyle = style.tech ? style.text.dark : style.text.light;
  wrap(ctx, s.maly, SLIDE_W - 320).forEach((l, i) => ctx.fillText(l, SLIDE_W / 2, from + rows * step + 90 + i * 70));
}

/** Azzura Group: układy ze strony azzuragroup.com. */
function techSlide(ctx: CanvasRenderingContext2D, s: Scene, a: ReelAsset, where: Reel["napisy"], style: ReelStyle, tech: Tech, spot: SlideSpot) {
  const button = spot.count > 1 && spot.index === spot.count - 1;
  if (s.efekt === "plakat") {
    night(ctx, tech);
    drawLogo(ctx, 70, 60, 120, tech.night);
    const end = subline(ctx, s.maly, 70, headline(ctx, s.duzy, 70, 225, SLIDE_W - 140, 150, 3, style.text.dark, tech, style, STILL, false) + 6, style.text.soft, tech, style, 1, button);
    const top = Math.max(620, end + 24);
    if (cutout(s)) {
      house(ctx, (top + SLIDE_H) / 2 + 60, 130, 1, 0.7, 0.2);
      product(ctx, a, 90, top, SLIDE_W - 180, SLIDE_H - top - 80, STILL);
    } else {
      cover(ctx, a, 0, top, SLIDE_W, SLIDE_H - top);
      ctx.fillStyle = tech.accent;
      ctx.fillRect(0, top - 10, SLIDE_W, 10);
    }
    return guide(ctx, spot, style, true, false);
  }
  if (s.efekt === "ramka") {
    ctx.fillStyle = tech.light;
    ctx.fillRect(0, 0, SLIDE_W, SLIDE_H);
    ctx.fillStyle = tech.night;
    ctx.fillRect(0, 0, SLIDE_W, 200);
    drawLogo(ctx, 70, 40, 120, tech.night);
    const from = subline(ctx, s.maly, 70, headline(ctx, s.duzy, 70, 245, SLIDE_W - 140, 124, 2, style.text.light, tech, style, STILL, false), style.text.muted, tech, style, 1, button) + 16;
    const bw = SLIDE_W - 120;
    const bh = SLIDE_H - 60 - from;
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.16)";
    ctx.shadowBlur = 40;
    ctx.shadowOffsetY = 16;
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.roundRect(60, from, bw, bh, 14);
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.clip();
    if (cutout(s)) {
      const g = ctx.createLinearGradient(60, from, 60 + bw, from + bh);
      g.addColorStop(0, "#d4d4d8");
      g.addColorStop(1, tech.light);
      ctx.fillStyle = g;
      ctx.fillRect(60, from, bw, bh);
      product(ctx, a, 130, from + 45, bw - 140, bh - 90, STILL);
    } else cover(ctx, a, 60, from, bw, bh);
    ctx.restore();
    return guide(ctx, spot, style, true, false);
  }
  cover(ctx, a, 0, 0, SLIDE_W, SLIDE_H);
  ctx.textAlign = "left";
  ctx.letterSpacing = "-3px";
  const big = s.duzy.trim() ? fit(ctx, s.duzy, style.big, SLIDE_W - 220, 3, 120 * (style.scale ?? 1)) : { size: 0, lines: [] as string[] };
  const lh = big.size * 1.3;
  ctx.font = style.small.replace("SIZE", "52px");
  ctx.letterSpacing = "-1px";
  const under = wrap(ctx, s.maly, SLIDE_W - 340);
  const height = big.lines.length * lh + under.length * 86;
  let y = where === "gora" ? 170 : where === "srodek" ? (SLIDE_H - height) / 2 : SLIDE_H - 70 - height;
  const plate = (l: string, h: number, base: number, color: string, ink: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(60, y, ctx.measureText(l).width + 60, h + 1);
    ctx.fillStyle = ink;
    ctx.fillText(l, 90, y + base);
    y += h;
  };
  ctx.font = style.big.replace("SIZE", `${big.size}px`);
  ctx.letterSpacing = "-3px";
  big.lines.forEach((l) => plate(l, lh, big.size * 0.98, tech.night, style.text.dark));
  ctx.font = style.small.replace("SIZE", "52px");
  ctx.letterSpacing = "-1px";
  under.forEach((l) => plate(l, 86, 60, tech.accent, style.text.accent));
  guide(ctx, spot, style, false, true);
}

/** Dragonwood: ciepłe tło, dużo zdjęcia, spokojny napis na środku. */
function warmSlide(ctx: CanvasRenderingContext2D, s: Scene, a: ReelAsset, where: Reel["napisy"], style: ReelStyle, spot: SlideSpot) {
  const title = upper(s.duzy, style);
  ctx.textAlign = "center";
  ctx.letterSpacing = "3px";
  const small = style.small.replace("SIZE", "54px");
  const text = (big: { size: number; lines: string[] }, y: number, color: string, soft: string) => {
    ctx.font = style.big.replace("SIZE", `${big.size}px`);
    ctx.letterSpacing = "3px";
    ctx.fillStyle = color;
    big.lines.forEach((l, i) => ctx.fillText(l, SLIDE_W / 2, y + big.size * 0.86 + i * big.size * 1.16));
    const next = y + big.lines.length * big.size * 1.16 + (big.lines.length ? 14 : 0);
    ctx.font = small;
    ctx.letterSpacing = "0px";
    ctx.fillStyle = soft;
    const under = wrap(ctx, s.maly, SLIDE_W - 260);
    under.forEach((l, i) => ctx.fillText(l, SLIDE_W / 2, next + 50 + i * 66));
    return next + under.length * 66;
  };
  const none = { size: 0, lines: [] as string[] };
  if (s.efekt === "plakat" || s.efekt === "ramka") {
    const poster = s.efekt === "plakat";
    ctx.fillStyle = poster ? style.bg : style.paper;
    ctx.fillRect(0, 0, SLIDE_W, SLIDE_H);
    const end = text(title.trim() ? fit(ctx, title, style.big, SLIDE_W - 200, poster ? 3 : 2, (poster ? 116 : 88) * (style.scale ?? 1)) : none, 160, poster ? style.text.dark : style.text.light, poster ? style.text.soft : style.text.light);
    const top = Math.max(poster ? 520 : 400, end + 60);
    if (poster) cover(ctx, a, 0, top, SLIDE_W, SLIDE_H - top);
    else {
      ctx.fillStyle = "#fff";
      ctx.fillRect(80, top, SLIDE_W - 160, SLIDE_H - 80 - top);
      cover(ctx, a, 100, top + 20, SLIDE_W - 200, SLIDE_H - 120 - top);
    }
    return guide(ctx, spot, style, poster, false);
  }
  if (s.cale) {
    ctx.fillStyle = style.bg;
    ctx.fillRect(0, 0, SLIDE_W, SLIDE_H);
    const { w, h } = sizeOf(a);
    const k = Math.min(SLIDE_W / w, SLIDE_H / h);
    ctx.drawImage(a, (SLIDE_W - w * k) / 2, (SLIDE_H - h * k) / 2, w * k, h * k);
  } else cover(ctx, a, 0, 0, SLIDE_W, SLIDE_H);
  if (title.trim() || s.maly.trim()) {
    const big = title.trim() ? fit(ctx, title, style.big, SLIDE_W - 200, 3, 92 * (style.scale ?? 1)) : none;
    ctx.font = small;
    ctx.letterSpacing = "0px";
    const height = big.lines.length * big.size * 1.16 + 14 + wrap(ctx, s.maly, SLIDE_W - 260).length * 66;
    const top = where === "gora" ? 170 : where === "srodek" ? (SLIDE_H - height) / 2 : SLIDE_H - (spot.count > 1 ? 190 : 110) - height;
    const g = ctx.createLinearGradient(0, top - 240, 0, top + height + 240);
    g.addColorStop(0, "rgba(20,14,10,0)");
    g.addColorStop(0.4, "rgba(20,14,10,0.62)");
    g.addColorStop(where === "dol" ? 1 : 0.6, "rgba(20,14,10,0.62)");
    if (where !== "dol") g.addColorStop(1, "rgba(20,14,10,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, Math.max(0, top - 240), SLIDE_W, height + 480);
    text(big, top, style.text.photo, style.smallColor);
  }
  guide(ctx, spot, style, false, true);
}

/** Jedna plansza. Efekty ruchu z rolki („przejazd”, „suwak”…) to tutaj po prostu zdjęcie z napisem. */
export function drawSlide(ctx: CanvasRenderingContext2D, s: Scene | undefined, where: Reel["napisy"], a: ReelAsset | undefined, style: ReelStyle, spot: SlideSpot) {
  ctx.save();
  ctx.fillStyle = style.bg;
  ctx.fillRect(0, 0, SLIDE_W, SLIDE_H);
  if (s && a && sizeOf(a).ready) {
    if (s.efekt === "litery" && s.duzy.trim()) {
      word(ctx, s, a, style);
      guide(ctx, spot, style, Boolean(style.tech), false);
    } else if (style.tech) techSlide(ctx, s, a, where, style, style.tech, spot);
    else warmSlide(ctx, s, a, where, style, spot);
  }
  ctx.restore();
}
