import type { ArticlePhoto, AuthorKey, Diagram, Graphics, SavedArticle } from "@/lib/articlesCore";
import { headingsForGraphics, missingGraphics, photoKey, recentIdeas } from "@/lib/articlesCore";
import { cropPhoto, drawDiagram } from "./schemat";

/** Zapytania zakładki „Artykuły SEO” i kolejne kroki pisania oraz wysyłki. */
export async function call(url: string, init?: RequestInit) {
  const res = await fetch(url, init).catch(() => null);
  if (!res) throw new Error("Brak połączenia. Sprawdź internet i spróbuj ponownie.");
  const data = await res.json().catch(() => null);
  if (data?.ok) return data;
  const error = new Error(res.status === 401 ? "Sesja wygasła. Odśwież stronę i zaloguj się." : (data?.message ?? "Coś poszło nie tak. Spróbuj ponownie."));
  throw Object.assign(error, { missing: Boolean(data?.brakTabeli), status: res.status });
}
export const send = (url: string, method: string, body: unknown) => call(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
export const messageOf = (e: unknown) => (e instanceof Error ? e.message : "Coś poszło nie tak. Spróbuj ponownie.");

/** Krok z modelem: przy chwilowym błędzie jedna druga próba. Limitu nie ponawiamy. */
async function step(body: unknown) {
  try {
    return await send("/api/artykuly", "POST", body);
  } catch (e) {
    if ((e as { status?: number }).status !== 502) throw e;
    return send("/api/artykuly", "POST", body);
  }
}

export type Brief = { tytul: string; fraza: string; frazy: string; produkt: string; material: string; wytyczne: string; slowa: string };
export type Photo = { plik: string; mini: string };
/** Co już powstało, gdy pisanie się przerwało. „Dokończ” zaczyna od tego miejsca. */
export type Progress = { plan?: SavedArticle["plan"]; first?: string; tekst?: string; liczby: string[] };

export const STEPS = ["Wybieram pomysł i układam plan", "Piszę pierwszą część", "Piszę drugą część i pytania", "Dobieram zdjęcia i rysuję schematy"];

const photoUrl = (plik: string, mini = false) => `/api/artykuly/zdjecia?${new URLSearchParams({ plik, ...(mini && { mini: "1" }) })}`;
export { photoUrl };

function dataUrl(blob: Blob): Promise<string> {
  return new Promise((ok, no) => {
    const reader = new FileReader();
    reader.onload = () => ok(String(reader.result));
    reader.onerror = () => no(new Error("Nie udało się odczytać zdjęcia."));
    reader.readAsDataURL(blob);
  });
}

/** Zdjęcia z folderu „Materiały” pasujące do tematu, z miniaturami. Pusta lista ma `powod`: co powiedzieć osobie. */
export async function loadPhotos(brief: Pick<Brief, "tytul" | "fraza" | "produkt"> & { tresc?: string }, strona: number, used: string[] = []): Promise<{ photos: Photo[]; powod: string }> {
  const { zdjecia, powod = "" } = (await call(`/api/artykuly/zdjecia?${new URLSearchParams({ tytul: brief.tytul, fraza: brief.fraza, produkt: brief.produkt, tresc: brief.tresc ?? "", strona: String(strona) })}`)) as { zdjecia: string[]; powod?: string };
  // Zdjęć z ostatnich artykułów nie proponujemy, chyba że innych nie ma.
  const old = new Set(used.map(photoKey));
  const fresh = zdjecia.filter((z) => !old.has(photoKey(z)));
  const all = await Promise.all(
    (fresh.length >= 4 ? fresh : zdjecia).map(async (plik) => {
      const res = await fetch(photoUrl(plik, true)).catch(() => null);
      const blob = res?.ok ? await res.blob() : null;
      return blob?.type === "image/webp" && blob.size < 85_000 ? [{ plik, mini: await dataUrl(blob) }] : [];
    }),
  );
  const photos = all.flat();
  return { photos, powod: powod || (photos.length ? "" : "Nie udało się wczytać zdjęć. Spróbuj ponownie.") };
}

export async function chooseGraphics(brief: Pick<Brief, "tytul" | "fraza" | "produkt">, tekst: string, photos: Photo[], earlier: SavedArticle[]): Promise<Graphics> {
  const { grafiki } = await step({ tryb: "grafiki", tytul: brief.tytul, fraza: brief.fraza, tekst, ostatnio: recentIdeas(earlier).schematy, zdjecia: photos });
  return grafiki;
}

/** Śródtytuły artykułu: po nich dobieramy zdjęcia do treści, a nie tylko do tytułu. */
export const photoTopic = (tekst: string) => headingsForGraphics(tekst).join(" ").slice(0, 1200);
export const usedPhotos = (earlier: SavedArticle[]) => earlier.slice(-12).flatMap((a) => a.grafiki?.zdjecia.map((z) => z.plik) ?? []);

/** Cały artykuł: plan, dwie części i grafiki. `earlier` to poprzednie szkice, żeby nowy miał inny układ. */
export async function writeAll(brief: Brief, earlier: SavedArticle[], done: Progress, onStep: (n: number) => void) {
  const topic = { tytul: brief.tytul, fraza: brief.fraza, frazy: brief.frazy, produkt: brief.produkt, material: brief.material, wytyczne: brief.wytyczne, slowa: brief.slowa };
  if (!done.plan) {
    onStep(0);
    const { uklady, srodtytuly } = recentIdeas(earlier);
    const r = await step({ tryb: "plan", ...topic, poprzednie: { uklady, srodtytuly } });
    done.plan = r.plan as SavedArticle["plan"];
    done.liczby.push(...r.liczby);
  }
  if (!done.first) {
    onStep(1);
    const r = await step({ tryb: "tekst", czesc: 1, plan: done.plan, poczatek: "", ...topic });
    done.first = r.tekst as string;
    done.liczby.push(...r.liczby);
  }
  if (!done.tekst) {
    onStep(2);
    const r = await step({ tryb: "tekst", czesc: 2, plan: done.plan, poczatek: done.first.slice(0, 24_000), ...topic });
    done.tekst = `${done.first}\n\n${r.tekst}`;
    done.liczby.push(...r.liczby);
  }
  onStep(3);
  const article: SavedArticle = { fraza: brief.fraza, frazy: brief.frazy, produkt: brief.produkt, plan: done.plan, tekst: done.tekst };
  let uwaga = "";
  try {
    const { photos, powod } = await loadPhotos({ ...brief, tresc: photoTopic(done.tekst) }, 0, usedPhotos(earlier));
    article.grafiki = await chooseGraphics(brief, done.tekst, photos, earlier);
    uwaga = missingGraphics(article.grafiki, powod);
  } catch (e) {
    // Tekst jest gotowy, więc brak grafik go nie kasuje.
    uwaga = `Tekst jest gotowy, ale bez grafik. ${messageOf(e)}`;
  }
  return { article, liczby: [...new Set(done.liczby)], uwaga };
}

/** Plik grafiki do wysłania: zdjęcie z folderu „Materiały”, przycięte jak na blogu. */
async function photoBlob(z: ArticlePhoto) {
  const res = await fetch(photoUrl(z.plik)).catch(() => null);
  if (!res?.ok) throw new Error(`Nie ma już zdjęcia „${z.plik.split("/").at(-1)}”. Wybierz inne.`);
  return cropPhoto(await res.blob());
}

/** Wysyłka: najpierw grafiki, potem wpis. `save` zapamiętuje to, co już jest w WordPressie. */
export async function sendToSite(
  autor: AuthorKey,
  article: SavedArticle,
  publikuj: boolean,
  save: (a: SavedArticle) => void,
  onStep: (text: string) => void,
) {
  const sent = { id: 0, edycja: "", adres: "", ...article.wordpress, autor, pliki: { ...article.wordpress?.pliki } };
  let current: SavedArticle = { ...article, wordpress: sent };
  const jobs: { key: string; alt: string; blob: () => Promise<Blob> }[] = [
    ...(article.grafiki?.zdjecia ?? []).map((z) => ({ key: z.plik, alt: z.alt, blob: () => photoBlob(z) })),
    ...(article.grafiki?.schematy ?? []).map((d: Diagram) => ({ key: JSON.stringify(d), alt: d.alt, blob: () => drawDiagram(d) })),
  ].filter((j) => !sent.pliki[j.key]);
  for (const [i, job] of jobs.entries()) {
    onStep(`Wysyłam grafikę ${i + 1} z ${jobs.length}`);
    const { id, url } = await call(`/api/artykuly/wordpress?${new URLSearchParams({ alt: job.alt })}`, { method: "POST", headers: { "content-type": "image/webp" }, body: await job.blob() });
    sent.pliki = { ...sent.pliki, [job.key]: { id, url } };
    current = { ...current, wordpress: { ...sent } };
    save(current);
  }
  onStep(publikuj ? "Dodaję artykuł na stronę" : "Zapisuję szkic w WordPressie");
  const r = await send("/api/artykuly/wordpress", "POST", { autor, artykul: current, publikuj });
  current = { ...current, wordpress: { autor, id: r.id, edycja: r.edycja, adres: r.adres, pliki: sent.pliki } };
  return { article: current, seo: r.seo as boolean, opublikowany: r.opublikowany as boolean };
}
