import { isAdminEmail } from "@/lib/admin";
import { productsFor } from "@/lib/articles";
import { choosePhotos, photoFolder, rankPhotos } from "@/lib/articlesCore";
import { photoForWeb, photosIn, planFolderEnabled, thumbnail } from "@/lib/planFolder";
import { getCurrentUser } from "@/lib/supabase/server";

/**
 * Zdjęcia do artykułu z folderu „Materiały” (tylko administrator i tylko na komputerze, jak w Planerze).
 * Bez `plik`: lista zdjęć pasujących do tematu i śródtytułów. Z `plik`: samo zdjęcie, zmniejszone.
 */
export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return new Response("Brak dostępu. Zaloguj się.", { status: 401 });
  const q = new URL(req.url).searchParams;
  const allowed = planFolderEnabled() && isAdminEmail(user.email);
  const plik = q.get("plik");
  if (plik !== null) {
    // Nazwa musi być na liście plików z folderu, więc adres nie wyprowadzi poza „Materiały”.
    const file = allowed ? (await photosIn(plik.split("/")[1] ?? "")).find((f) => f.webkitRelativePath === plik.normalize("NFC")) : null;
    const image = file ? await (q.has("mini") ? thumbnail(file.full) : photoForWeb(file.full).catch(() => null)) : null;
    if (!image) return new Response("Nie ma takiego zdjęcia.", { status: 404 });
    return new Response(new Uint8Array(image), { headers: { "Content-Type": "image/webp", "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff" } });
  }
  if (!allowed) return Response.json({ ok: true, zdjecia: [], razem: 0 });
  const products = productsFor({ tytul: q.get("tytul") ?? "", fraza: q.get("fraza") ?? "", produkt: q.get("produkt") ?? "" });
  const folders = [...new Set(products.flatMap((p) => photoFolder(p.slug) ?? []))].slice(0, 2);
  const names = (await photosIn()).map((f) => f.webkitRelativePath).sort((a, b) => a.localeCompare(b, "pl"));
  const text = ["tytul", "fraza", "tresc"].map((k) => (q.get(k) ?? "").slice(0, 1500)).join("\n");
  const ranked = rankPhotos(names, folders, text);
  const strona = Math.max(0, Math.trunc(Number(q.get("strona"))) || 0);
  return Response.json({ ok: true, zdjecia: choosePhotos(ranked, strona), razem: ranked.length });
}
