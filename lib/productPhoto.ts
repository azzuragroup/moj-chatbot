import { fullSize, pagePhoto } from "./productImageCore";
import type { Produkt } from "./catalogData";

const MAX = 12 * 1024 * 1024;
export type Photo = { data: Uint8Array; type: string };

async function image(url: string): Promise<Photo | null> {
  const res = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(10_000) });
  const type = res.headers.get("content-type")?.split(";")[0] ?? "";
  if (!res.ok || !/^image\/(jpeg|png|webp)$/.test(type) || Number(res.headers.get("content-length") ?? 0) > MAX) return null;
  const data = new Uint8Array(await res.arrayBuffer());
  return data.length && data.length <= MAX ? { data, type } : null;
}

/** Zdjęcie produktu z jego publicznej strony. Adres strony bierzemy wyłącznie z katalogu, nigdy z przeglądarki. */
export async function productPhoto(p: Produkt, full: boolean): Promise<Photo | null> {
  try {
    if (!p.link.startsWith("https://azzuragroup.com/produkty/")) return null;
    const page = await fetch(p.link, { redirect: "error", signal: AbortSignal.timeout(10_000) });
    const url = page.ok ? pagePhoto(await page.text()) : null;
    if (!url) return null;
    return (full ? await image(fullSize(url)).catch(() => null) : null) ?? (await image(url));
  } catch {
    return null;
  }
}
