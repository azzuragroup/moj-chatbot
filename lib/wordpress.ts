import "server-only";
import { imageBlock, markdownToBlocks } from "@/components/markdown";
import { blogTerms } from "./articles";
import { authorsOn, polishDay, sections, slugify, type AuthorKey, type SavedArticle } from "./articlesCore";

/**
 * Wysyłka szkicu na bloga azzuragroup.com przez REST API WordPressa.
 * Jedno konto (rola Redaktor, bo tylko ona może podpisać wpis inną osobą) i jego „hasło aplikacji”, tylko w zmiennych serwera.
 * Dotykamy wyłącznie wpisów, mediów i pól SEO wpisu: nigdy użytkowników, stron ani ustawień.
 * Najpierw zawsze powstaje szkic. Na stronę wchodzi dopiero, gdy osoba kliknie publikację i wpis jest kompletny.
 */
const SITE = "https://azzuragroup.com";
const PATHS = /^\/(wp\/v2\/(posts|media)(\/\d+)?(\?[^/]*)?|rankmath\/v1\/updateMeta)$/;

export class WordPressError extends Error {}

const login = () => ({ user: process.env.WORDPRESS_USER, password: process.env.WORDPRESS_APP_PASSWORD });

/** Numer osoby w WordPressie (z adresu jej profilu: user_id=…). To nie jest sekret, ale trzymamy go obok loginu. */
const authorId = (autor: AuthorKey) => Number(/^\s*(\d+)\s*$/.exec(process.env[`WORDPRESS_AUTHOR_${autor.toUpperCase()}`] ?? "")?.[1] ?? 0);

/** Autorzy dostępni dziś, którzy mają wpisany numer. Bez loginu konta nie ma żadnego. */
export const readyAuthors = () =>
  login().user && login().password
    ? authorsOn(polishDay(new Date()))
        .filter((a) => authorId(a.klucz))
        .map(({ klucz, nazwa }) => ({ klucz, nazwa }))
    : [];

async function wp(path: string, init: { method?: string; headers?: Record<string, string>; body?: BodyInit } = {}) {
  if (!PATHS.test(path)) throw new WordPressError("Niedozwolony adres.");
  const { user, password } = login();
  const token = Buffer.from(`${user}:${password}`).toString("base64");
  const res = await fetch(`${SITE}/wp-json${path}`, {
    ...init,
    headers: { ...init.headers, Authorization: `Basic ${token}` },
    // Dane logowania nie pójdą za przekierowaniem na inny adres.
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(30_000),
  }).catch(() => null);
  if (!res) throw new WordPressError("Strona azzuragroup.com nie odpowiada. Spróbuj ponownie za chwilę.");
  if (res.ok) return (await res.json()) as Record<string, unknown>;
  // Do dziennika tylko numer błędu i adres, bez treści i danych logowania.
  console.error("[wordpress]", res.status, path.split("?")[0]);
  if (res.status === 401) throw new WordPressError(await loginProblem(res));
  if (res.status === 403) throw new WordPressError("Konto w WordPressie nie ma do tego uprawnień. Potrzebna jest rola Redaktor.");
  if (res.status === 404) throw Object.assign(new WordPressError("Nie ma takiego wpisu w WordPressie."), { notFound: true });
  throw new WordPressError(`WordPress zwrócił błąd ${res.status}. Spróbuj ponownie.`);
}

/** Zły login czy serwer strony, który w ogóle nie przekazuje danych logowania do WordPressa. */
async function loginProblem(res: Response) {
  const code = ((await res.json().catch(() => null)) as { code?: string } | null)?.code ?? "";
  return /^(rest_cannot|rest_forbidden|rest_not_logged_in)/.test(code)
    ? "Serwer strony nie przekazuje logowania do WordPressa. Trzeba to włączyć na hostingu (nagłówek Authorization). Login i hasło mogą być poprawne."
    : "WordPress nie przyjął logowania. Sprawdź login i hasło aplikacji.";
}

const json = (body: unknown) => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

/** Grafika do biblioteki mediów, z opisem alternatywnym. */
export async function uploadImage(data: Uint8Array<ArrayBuffer>, alt: string) {
  const media = await wp("/wp/v2/media", {
    method: "POST",
    headers: { "Content-Type": "image/webp", "Content-Disposition": `attachment; filename="${slugify(alt)}.webp"` },
    body: data,
  });
  const id = Number(media.id);
  await wp(`/wp/v2/media/${id}`, json({ alt_text: alt, title: alt }));
  return { id, url: String(media.source_url) };
}

/** Treść wpisu: wstęp, sekcje, a grafiki zaraz pod śródtytułami. */
export function postContent({ plan, tekst, grafiki, wordpress }: SavedArticle) {
  const pliki = wordpress?.pliki ?? {};
  const images = [
    ...(grafiki?.zdjecia ?? []).map((z) => ({ h2: z.h2, alt: z.alt, plik: pliki[z.plik] })),
    ...(grafiki?.schematy ?? []).map((d) => ({ h2: d.h2, alt: d.alt, plik: pliki[JSON.stringify(d)] })),
  ];
  return [
    markdownToBlocks(plan.wstep),
    ...sections(tekst).flatMap((s) => [
      s.h2 ? markdownToBlocks(`## ${s.h2}`) : "",
      ...(s.h2 ? images.filter((i) => i.h2 === s.h2 && i.plik).map((i) => imageBlock(i.plik!.id, i.plik!.url, i.alt)) : []),
      markdownToBlocks(s.tresc),
    ]),
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** Nowy szkic albo poprawiony ten sam, a po nim publikacja, jeśli osoba o nią prosi. Opublikowanego wpisu nie ruszamy. */
export async function sendPost(autor: AuthorKey, article: SavedArticle, publikuj: boolean) {
  const { plan, grafiki, wordpress } = article;
  const terms = await blogTerms();
  const ids = (names: string[] | undefined, map: Map<string, number>) => (names ?? []).flatMap((n) => map.get(n) ?? []);
  const cover = grafiki?.zdjecia.find((z) => !z.h2);
  // Jak na obecnym blogu: zawsze „Poradniki”, a do tego kategoria tematyczna.
  const kategorie = [...new Set(ids(["Poradniki", ...(grafiki?.kategorie ?? [])], terms.kategorie))];
  const post = {
    status: "draft",
    author: authorId(autor),
    lang: "pl",
    title: plan.h1,
    slug: slugify(plan.slug || plan.h1),
    excerpt: plan.metaOpis,
    content: postContent(article),
    featured_media: (cover && wordpress?.pliki[cover.plik]?.id) || 0,
    categories: kategorie,
    marka: ids(grafiki?.marki, terms.marki),
    "azz-tag": ids(grafiki?.tagi, terms.tagi),
  };
  let id = 0;
  if (wordpress?.id) {
    // Usunięty szkic: tworzymy nowy.
    const now = await wp(`/wp/v2/posts/${wordpress.id}?context=edit&_fields=id,status`).catch((e) => {
      if ((e as { notFound?: boolean }).notFound) return null;
      throw e;
    });
    if (now?.status === "draft") id = wordpress.id;
    else if (now && now.status !== "trash") throw new WordPressError("Ten wpis jest już opublikowany albo zaplanowany, więc go nie zmieniam. Popraw go w WordPressie.");
  }
  const saved = await wp(id ? `/wp/v2/posts/${id}` : "/wp/v2/posts", json(post));
  id = Number(saved.id);
  if (Number(saved.author) !== authorId(autor)) throw new WordPressError("WordPress nie ustawił wybranego autora, więc wpis został szkicem. Sprawdź numer autora i rolę konta.");
  let seo = true;
  try {
    await wp(
      "/rankmath/v1/updateMeta",
      json({
        objectType: "post",
        objectID: id,
        meta: {
          rank_math_title: plan.metaTytul,
          rank_math_description: plan.metaOpis,
          rank_math_focus_keyword: [article.fraza, ...article.frazy.split(",")].map((f) => f.trim()).filter(Boolean).slice(0, 5).join(","),
        },
      }),
    );
  } catch {
    // Szkic już jest, ale bez tytułu i opisu do Google nie wchodzi na stronę.
    seo = false;
  }
  const live = publikuj && seo ? await wp(`/wp/v2/posts/${id}`, json({ status: "publish" })) : null;
  const opublikowany = live?.status === "publish";
  return { id, edycja: `${SITE}/wp-admin/post.php?post=${id}&action=edit`, adres: opublikowany ? String(live?.link) : "", seo, opublikowany };
}
