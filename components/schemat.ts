import { barValue, type Diagram } from "@/lib/articlesCore";

/**
 * Schemat do artykułu w stylu grafik z bloga azzuragroup.com: 1200×750, jasne tło, białe pola, niebieskie wartości.
 * Rysowany w przeglądarce z danych artykułu, więc tekst na grafice jest zawsze ostry i po polsku.
 */
const W = 1200;
const H = 750;
const INK = "#101a24";
const BLUE = "#027dc7";
const GREY = "#5a6570";
const PALE = "#dcedf9";
const GREEN = "#2e9e5b";
const RED = "#cf3b34";

export async function drawDiagram(d: Diagram): Promise<Blob> {
  const family = getComputedStyle(document.documentElement).getPropertyValue("--font-inter").trim() || getComputedStyle(document.body).fontFamily;
  await Promise.all([400, 500, 700].map((w) => document.fonts.load(`${w} 24px ${family}`, "ąćęłńóśźż").catch(() => [])));
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const c = canvas.getContext("2d");
  if (!c) throw new Error("Ta przeglądarka nie rysuje grafik.");

  const font = (weight: number, size: number) => (c.font = `${weight} ${size}px ${family}`);
  const lines = (text: string, width: number) => {
    const out: string[] = [];
    for (const word of text.split(/\s+/).filter(Boolean)) {
      const last = out[out.length - 1];
      if (last !== undefined && c.measureText(`${last} ${word}`).width <= width) out[out.length - 1] = `${last} ${word}`;
      else out.push(word);
    }
    return out;
  };
  /** Tekst w ramce: zmniejsza się, aż zmieści się w podanej szerokości i liczbie linii. Zwraca dolną krawędź. */
  const text = (value: string, x: number, y: number, width: number, o: { weight: number; size: number; color: string; max: number; min?: number }) => {
    let size = o.size;
    let rows: string[];
    do {
      font(o.weight, size);
      rows = lines(value, width);
    } while ((rows.length > o.max || rows.some((r) => c.measureText(r).width > width)) && (size -= 1) > (o.min ?? 13));
    c.fillStyle = o.color;
    rows.forEach((r, i) => c.fillText(r, x, y + size + i * size * 1.3));
    return y + (rows.length ? size + (rows.length - 1) * size * 1.3 + size * 0.3 : 0);
  };
  const box = (x: number, y: number, w: number, h: number, fill: string, r = 16) => {
    c.beginPath();
    c.roundRect(x, y, w, h, r);
    c.fillStyle = fill;
    c.fill();
  };

  c.fillStyle = "#f0f5fa";
  c.fillRect(0, 0, W, H);
  const under = text(d.tytul, 60, 44, W - 120, { weight: 700, size: 42, color: INK, max: 2, min: 28 });
  const top = Math.max(text(d.podtytul, 60, under + 8, W - 120, { weight: 400, size: 25, color: GREY, max: 1, min: 16 }) + 26, 180);
  const bottom = 672;
  const n = d.karty.length;

  const badge = (label: string, x: number, y: number, r = 24, fill = BLUE) => {
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fillStyle = fill;
    c.fill();
    c.strokeStyle = "#ffffff";
    c.lineWidth = 4;
    c.stroke();
    font(700, r * 0.95);
    c.fillStyle = "#ffffff";
    c.textAlign = "center";
    c.fillText(label, x, y + r * 0.34);
    c.textAlign = "left";
  };
  /** Znak w kółku rysowany kreską, żeby wyglądał tak samo w każdej czcionce. */
  const sign = (yes: boolean, x: number, y: number, r = 24) => {
    badge("", x, y, r, yes ? GREEN : RED);
    c.beginPath();
    for (const [dx, dy, move] of yes ? [[-0.4, 0.05, 1], [-0.1, 0.35, 0], [0.42, -0.32, 0]] : [[-0.32, -0.32, 1], [0.32, 0.32, 0], [0.32, -0.32, 1], [-0.32, 0.32, 0]]) {
      if (move) c.moveTo(x + dx * r, y + dy * r);
      else c.lineTo(x + dx * r, y + dy * r);
    }
    c.lineWidth = r * 0.18;
    c.lineCap = "round";
    c.stroke();
    c.lineCap = "butt";
  };
  /** Numerowana lista obok rysunku. */
  const legend = (x: number, value: boolean) => {
    const h = Math.min(100, (bottom - top) / n);
    const from = top + (bottom - top - h * n) / 2;
    d.karty.forEach((k, i) => {
      const y = from + i * h;
      badge(String(i + 1), x + 24, y + h / 2);
      const width = W - 60 - x - 68;
      const label = value && k.duzy.trim() ? `${k.duzy.trim()} – ${k.nazwa}` : k.nazwa;
      const end = text(label, x + 68, y + h / 2 - 32, width, { weight: 700, size: 25, color: INK, max: 1, min: 15 });
      text(k.opis, x + 68, end + 1, width, { weight: 400, size: 20, color: GREY, max: h < 95 ? 1 : 2, min: 13 });
    });
  };

  if (d.rodzaj === "wykres") {
    const values = d.karty.map((k) => barValue(k.duzy)?.liczba ?? 0);
    const most = Math.max(...values, 1);
    const h = (bottom - top) / n;
    d.karty.forEach((k, i) => {
      const y = top + i * h;
      const end = text(k.nazwa, 60, y + h / 2 - 32, 330, { weight: 700, size: 25, color: INK, max: 1, min: 14 });
      text(k.opis, 60, end + 1, 330, { weight: 400, size: 19, color: GREY, max: 2, min: 12 });
      const bar = Math.min(64, h * 0.6);
      box(420, y + (h - bar) / 2, W - 60 - 420, bar, "#ffffff", 10);
      const w = Math.max(10, ((W - 60 - 420 - 170) * values[i]) / most);
      box(420, y + (h - bar) / 2, w, bar, values[i] === most ? BLUE : "#7fbfe8", 10);
      text(k.duzy, 420 + w + 16, y + h / 2 - 20, 150, { weight: 700, size: 30, color: BLUE, max: 1, min: 14 });
    });
  } else if (d.rodzaj === "tak-nie" || d.rodzaj === "lista") {
    const rows = Math.ceil(n / 2);
    const gap = 18;
    const w = (W - 120 - gap) / 2;
    const h = (bottom - top - gap * (rows - 1)) / rows;
    // „Tak” najpierw, żeby od razu było widać, do czego materiał pasuje.
    const list = d.rodzaj === "tak-nie" ? [...d.karty].sort((a, b) => Number(isNo(a.duzy)) - Number(isNo(b.duzy))) : d.karty;
    list.forEach((k, i) => {
      // Ostatnia karta przy nieparzystej liczbie zajmuje cały wiersz.
      const wide = i === n - 1 && n % 2 === 1;
      const x = 60 + (i % 2) * (w + gap);
      const y = top + Math.floor(i / 2) * (h + gap);
      const width = wide ? W - 120 : w;
      box(x, y, width, h, "#ffffff");
      if (d.rodzaj === "tak-nie") sign(!isNo(k.duzy), x + 52, y + h / 2, 27);
      else {
        c.beginPath();
        c.roundRect(x + 28, y + h / 2 - 23, 46, 46, 10);
        c.fillStyle = PALE;
        c.fill();
        c.strokeStyle = BLUE;
        c.lineWidth = 3;
        c.stroke();
        c.beginPath();
        c.moveTo(x + 39, y + h / 2 + 1);
        c.lineTo(x + 48, y + h / 2 + 10);
        c.lineTo(x + 64, y + h / 2 - 9);
        c.lineWidth = 5;
        c.stroke();
      }
      const end = text(k.nazwa, x + 98, y + h / 2 - (k.opis ? 40 : 16), width - 122, { weight: 700, size: 26, color: INK, max: 1, min: 15 });
      text(k.opis, x + 98, end + 3, width - 122, { weight: 400, size: 21, color: GREY, max: 2, min: 13 });
    });
  } else if (d.rodzaj === "dom") {
    const ground = bottom - 30;
    const eave = top + 170;
    box(130, eave, 370, ground - eave, PALE, 0);
    // Pionowe deski na ścianie.
    c.fillStyle = "#c3dff2";
    for (let x = 160; x < 500; x += 30) c.fillRect(x, eave, 3, ground - eave);
    c.strokeStyle = INK;
    c.lineWidth = 6;
    c.strokeRect(130, eave, 370, ground - eave);
    c.beginPath();
    c.moveTo(85, eave + 14);
    c.lineTo(315, top + 20);
    c.lineTo(545, eave + 14);
    c.closePath();
    c.fillStyle = "#33536b";
    c.fill();
    c.stroke();
    box(340, eave + 70, 100, 100, "#ffffff", 4);
    c.strokeRect(340, eave + 70, 100, 100);
    c.beginPath();
    c.moveTo(390, eave + 70);
    c.lineTo(390, eave + 170);
    c.stroke();
    c.fillStyle = "#8d99a3";
    c.fillRect(127, ground - 36, 376, 36);
    c.fillStyle = "#b98a5a";
    c.fillRect(503, ground - 16, 97, 16);
    c.fillStyle = "#8b7a63";
    c.fillRect(50, ground, 560, 14);
    const at: Record<string, [number, number]> = {
      dach: [315, top + 100],
      okap: [92, eave + 14],
      ściana: [225, eave + 110],
      okno: [440, eave + 70],
      narożnik: [500, eave + 190],
      cokół: [315, ground - 18],
      taras: [570, ground - 16],
    };
    d.karty.forEach((k, i) => {
      const [x, y] = at[k.duzy.trim().toLowerCase()] ?? at.ściana;
      badge(String(i + 1), x, y);
    });
    legend(650, false);
  } else if (d.rodzaj === "koło") {
    const cx = 325;
    const cy = (top + bottom) / 2;
    const r = Math.min(190, (bottom - top) / 2 - 34);
    const shades = [BLUE, "#7fbfe8", "#33536b", "#4fa3d8", "#a9d4ef"];
    d.karty.forEach((_, i) => {
      const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
      const b = a + (2 * Math.PI) / n - 0.09;
      c.beginPath();
      c.arc(cx, cy, r, a, b);
      c.strokeStyle = shades[i % shades.length];
      c.lineWidth = 52;
      c.stroke();
      // Grot na końcu odcinka: kolejność idzie zgodnie z zegarem.
      c.save();
      c.translate(cx + Math.cos(b) * r, cy + Math.sin(b) * r);
      c.rotate(b + Math.PI / 2);
      c.beginPath();
      c.moveTo(-2, -38);
      c.lineTo(30, 0);
      c.lineTo(-2, 38);
      c.closePath();
      c.fillStyle = shades[i % shades.length];
      c.fill();
      c.restore();
    });
    d.karty.forEach((_, i) => {
      const m = -Math.PI / 2 + ((i + 0.5) * 2 * Math.PI) / n;
      badge(String(i + 1), cx + Math.cos(m) * r, cy + Math.sin(m) * r, 26, INK);
    });
    legend(620, true);
  } else if (d.rodzaj === "warstwy") {
    const gap = 12;
    const h = (bottom - top - gap * (n - 1)) / n;
    d.karty.forEach((k, i) => {
      const y = top + i * (h + gap);
      box(60, y, W - 120, h, "#ffffff");
      // Pasek warstwy: im głębiej, tym dalej w prawo.
      box(60 + i * 26, y, 150, h, i % 2 ? "#b9dcf3" : PALE);
      c.strokeStyle = BLUE;
      c.lineWidth = 2;
      c.stroke();
      const x = 60 + (n - 1) * 26 + 150 + 32;
      const value = k.duzy.trim();
      if (value) text(value, W - 60 - 200, y + h / 2 - 20, 176, { weight: 700, size: 30, color: BLUE, max: 1, min: 16 });
      const width = W - 60 - (value ? 224 : 24) - x;
      const end = text(k.nazwa, x, y + h / 2 - (k.opis ? 34 : 14), width, { weight: 700, size: 25, color: INK, max: 1, min: 16 });
      text(k.opis, x, end + 1, width, { weight: 400, size: 19, color: GREY, max: 1, min: 13 });
    });
  } else {
    const steps = d.rodzaj === "kroki";
    const gap = 18;
    const w = (W - 120 - gap * (n - 1)) / n;
    const y = steps ? top + 44 : top;
    if (steps) {
      c.strokeStyle = BLUE;
      c.lineWidth = 3;
      c.beginPath();
      c.moveTo(60 + w / 2, top + 30);
      c.lineTo(W - 60 - w / 2, top + 30);
      c.stroke();
    }
    d.karty.forEach((k, i) => {
      const x = 60 + i * (w + gap);
      box(x, y, w, bottom - y, "#ffffff");
      const inner = w - 44;
      let at = y + (steps ? 50 : 30);
      if (steps) {
        c.beginPath();
        c.arc(x + w / 2, top + 30, 30, 0, Math.PI * 2);
        c.fillStyle = BLUE;
        c.fill();
        c.textAlign = "center";
        font(700, 28);
        c.fillStyle = "#ffffff";
        c.fillText(String(i + 1), x + w / 2, top + 40);
        c.textAlign = "left";
      }
      const value = k.duzy.trim();
      if (value && !(steps && value === String(i + 1))) at = text(value, x + 22, at, inner, { weight: 700, size: 44, color: BLUE, max: 1, min: 18 }) + 16;
      // Przy grubościach w milimetrach pasek pokazuje, jak gruba jest płyta względem pozostałych.
      const mm = d.rodzaj === "karty" && d.karty.every((q) => /\d\s*mm/.test(q.duzy)) ? Math.max(...(k.duzy.match(/\d+(?:[.,]\d+)?/g) ?? ["0"]).map((v) => Number(v.replace(",", ".")))) : 0;
      if (mm) {
        box(x + 22, at + 6, inner, Math.min(36, Math.max(4, mm * 1.6)), BLUE, 2);
        at += 60;
      }
      at = text(k.nazwa, x + 22, at, inner, { weight: 700, size: 28, color: INK, max: 3, min: 15 }) + 16;
      c.fillStyle = "#d8e2ea";
      c.fillRect(x + 22, at, inner, 2);
      text(k.opis, x + 22, at + 16, inner, { weight: 400, size: 26, color: GREY, max: 7, min: 13 });
    });
  }

  font(500, 20);
  c.fillStyle = GREY;
  c.textAlign = "right";
  c.fillText("azzuragroup.com", W - 60, 718);
  return toWebp(canvas);
}

const isNo = (value: string) => value.trim().toLowerCase() === "nie";

function toWebp(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((ok, no) =>
    canvas.toBlob((b) => (b?.type === "image/webp" ? ok(b) : no(new Error("Ta przeglądarka nie zapisuje grafik WebP. Użyj Chrome albo Firefoksa."))), "image/webp", 0.88),
  );
}

/** Zdjęcie przycięte do 16:9, najwyżej 1200×675, jak grafiki główne na blogu. */
export async function cropPhoto(source: Blob): Promise<Blob> {
  const image = await createImageBitmap(source);
  const ratio = 16 / 9;
  const sw = Math.min(image.width, image.height * ratio);
  const sh = sw / ratio;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(Math.min(1200, sw));
  canvas.height = Math.round(canvas.width / ratio);
  canvas.getContext("2d")!.drawImage(image, (image.width - sw) / 2, (image.height - sh) / 2, sw, sh, 0, 0, canvas.width, canvas.height);
  image.close();
  return toWebp(canvas);
}
