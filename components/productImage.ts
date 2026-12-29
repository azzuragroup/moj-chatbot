import { AI_PREFIX } from "@/lib/productImageCore";

export type ProductOption = { slug: string; nazwa: string };
type Ask = { tryb: "strona"; slug: string } | { tryb: "ai"; slug: string; pionowy: boolean; pomysl: string };

const nearWhite = (d: Uint8ClampedArray, i: number) => d[i] > 243 && d[i + 1] > 243 && d[i + 2] > 243;

/** Produkt na białym tle: przycina puste brzegi i ustawia go na środku planszy 4:5, żeby kadr niczego nie uciął. */
function centered(source: HTMLCanvasElement): HTMLCanvasElement {
  const { width: w, height: h } = source;
  const d = source.getContext("2d")!.getImageData(0, 0, w, h).data;
  if (![0, w - 1, (h - 1) * w, h * w - 1].every((i) => nearWhite(d, i * 4))) return source;
  let [x0, y0, x1, y1] = [w, h, 0, 0];
  for (let y = 0; y < h; y += 2)
    for (let x = 0; x < w; x += 2)
      if (!nearWhite(d, (y * w + x) * 4)) [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
  if (x1 <= x0 || y1 <= y0) return source;
  const out = document.createElement("canvas");
  [out.width, out.height] = [1080, 1350];
  const ctx = out.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.imageSmoothingQuality = "high";
  const [cw, ch] = [x1 - x0 + 2, y1 - y0 + 2];
  const scale = Math.min((out.width * 0.84) / cw, (out.height * 0.6) / ch);
  ctx.drawImage(source, x0, y0, cw, ch, (out.width - cw * scale) / 2, (out.height - ch * scale) / 2 - 60, cw * scale, ch * scale);
  return out;
}

/** Zdjęcie ze strony firmy albo obraz AI, gotowe do dodania do posta jako JPG. */
export async function productImage(ask: Ask): Promise<{ ok: true; file: File } | { ok: false; message: string }> {
  try {
    const res = await fetch("/api/planer/obraz", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(ask) });
    if (res.status === 401) return { ok: false, message: "Sesja wygasła. Zaloguj się ponownie." };
    if (!res.ok) return { ok: false, message: (await res.json().catch(() => null))?.message ?? "Nie udało się przygotować obrazu. Spróbuj ponownie." };
    const bitmap = await createImageBitmap(await res.blob());
    const canvas = document.createElement("canvas");
    [canvas.width, canvas.height] = [bitmap.width, bitmap.height];
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
    const final = ask.tryb === "strona" ? centered(canvas) : canvas;
    const blob = await new Promise<Blob | null>((done) => final.toBlob(done, "image/jpeg", 0.92));
    if (!blob) return { ok: false, message: "Nie udało się zapisać obrazu. Spróbuj ponownie." };
    return { ok: true, file: new File([blob], `${ask.tryb === "ai" ? AI_PREFIX : "strona-"}${ask.slug}.jpg`, { type: "image/jpeg" }) };
  } catch {
    return { ok: false, message: "Nie udało się pobrać obrazu. Sprawdź internet i spróbuj ponownie." };
  }
}
