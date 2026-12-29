import { isAdminEmail } from "@/lib/admin";
import { productsFor } from "@/lib/articles";
import { choosePhotos, photoFolder, photoKey, rankPhotos } from "@/lib/articlesCore";
import { isImage } from "@/lib/contentPlanCore";
import { listCloudFiles, materialLink } from "@/lib/planCloud";
import { photoForWeb, photosIn, planFolderEnabled, thumbnail } from "@/lib/planFolder";
import { getCurrentUser } from "@/lib/supabase/server";

/**
 * Zdjęcia do artykułu z folderu „Materiały” (tylko administrator): na komputerze z dysku, w internecie z jego kopii w prywatnym zasobniku.
 * Bez `plik`: lista zdjęć pasujących do tematu i śródtytułów. Z `plik`: samo zdjęcie, zmniejszone.
 */
export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return new Response("Brak dostępu. Zaloguj się.", { status: 401 });
  const q = new URL(req.url).searchParams;
  const allowed = isAdminEmail(user.email);
  const plik = q.get("plik");
  if (plik !== null) {
    if (allowed && !planFolderEnabled()) {
      const link = await materialLink(plik, q.has("mini"));
      // Krócej niż ważność linku, żeby przeglądarka nie wróciła do wygasłego.
      if (link) return new Response(null, { status: 302, headers: { Location: link, "Cache-Control": "private, max-age=3000" } });
    }
    // Nazwa musi być na liście plików z folderu, więc adres nie wyprowadzi poza „Materiały”.
    const file = allowed && planFolderEnabled() ? (await photosIn(plik.split("/")[1] ?? "")).find((f) => photoKey(f.webkitRelativePath) === photoKey(plik)) : null;
    const image = file ? await (q.has("mini") ? thumbnail(file.full) : photoForWeb(file.full).catch(() => null)) : null;
    if (!image) return new Response("Nie ma takiego zdjęcia.", { status: 404 });
    return new Response(new Uint8Array(image), { headers: { "Content-Type": "image/webp", "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff" } });
  }
  if (!allowed) return Response.json({ ok: true, zdjecia: [], razem: 0, powod: "Zdjęcia do artykułów dobiera tylko administrator." });
  const products = productsFor({ tytul: q.get("tytul") ?? "", fraza: q.get("fraza") ?? "", produkt: q.get("produkt") ?? "" });
  const folders = [...new Set(products.flatMap((p) => photoFolder(p.slug) ?? []))].slice(0, 2);
  const names = (await photoNames().catch(() => null))?.sort((a, b) => a.localeCompare(b, "pl"));
  if (!names) return Response.json({ ok: true, zdjecia: [], razem: 0, powod: "Nie udało się odczytać zdjęć z folderu „Materiały”. Spróbuj ponownie." });
  const text = ["tytul", "fraza", "tresc"].map((k) => (q.get(k) ?? "").slice(0, 1500)).join("\n");
  const ranked = rankPhotos(names, folders, text);
  const strona = Math.max(0, Math.trunc(Number(q.get("strona"))) || 0);
  const zdjecia = choosePhotos(ranked, strona);
  return Response.json({ ok: true, zdjecia, razem: ranked.length, powod: zdjecia.length ? "" : `W folderze „Materiały” nie ma zdjęć do tego tematu${products.length ? ` (${products.map((p) => p.nazwa).join(", ")})` : ""}.` });
}

/** Wszystkie zdjęcia z „Materiały”, np. „Materiały/Fibrex/plik.jpg”. */
async function photoNames() {
  if (planFolderEnabled()) return (await photosIn()).map((f) => f.webkitRelativePath);
  return (await listCloudFiles()).filter((f) => f.folder === "materialy" && isImage(f.name)).map((f) => f.webkitRelativePath.replace(/^Azzura-Studio\//, ""));
}
