import { createReadStream } from "node:fs";
import { Readable } from "node:stream";
import { getCurrentUser } from "@/lib/supabase/server";
import { canEditPlan, isAdminEmail } from "@/lib/admin";
import { looksLikeMedia, parseRange, safeMediaName } from "@/lib/contentPlanCore";
import { mediaLink } from "@/lib/planCloud";
import { addMedia, findMedia, planFolderEnabled, thumbnail } from "@/lib/planFolder";

async function denied() {
  const user = await getCurrentUser();
  if (!user) return new Response("Brak dostępu. Zaloguj się.", { status: 401 });
  if (!(planFolderEnabled() ? isAdminEmail(user.email) : canEditPlan(user.email))) return new Response("Brak dostępu.", { status: 403 });
  return null;
}

/** Zdjęcie albo film z planu (na komputerze tylko administrator, w internecie także PLANNER_EMAILS). W internecie: przekierowanie na podpisany link ważny godzinę. */
export async function GET(req: Request) {
  const no = await denied();
  if (no) return no;
  const q = new URL(req.url).searchParams;
  if (!planFolderEnabled()) {
    const link = await mediaLink(q.get("nazwa") ?? "", { pobierz: q.has("pobierz"), mini: q.has("mini") });
    if (!link) return new Response("Nie ma takiego pliku.", { status: 404 });
    // Krócej niż ważność linku, żeby przeglądarka nie wróciła do wygasłego.
    return new Response(null, { status: 302, headers: { Location: link, "Cache-Control": q.has("pobierz") ? "no-store" : "private, max-age=3000" } });
  }
  const file = await findMedia(q.get("miesiac") ?? "", q.get("nazwa") ?? "");
  if (!file) return new Response("Nie ma takiego pliku.", { status: 404 });

  const small = q.has("mini") && file.type.startsWith("image/") ? await thumbnail(file.full) : null;
  if (small) return new Response(new Uint8Array(small), { headers: { "Content-Type": "image/webp", "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff" } });

  // Film odtwarza się i przewija w częściach (nagłówek Range).
  const range = parseRange(req.headers.get("range"), file.size);
  const { start, end } = range ?? { start: 0, end: file.size - 1 };
  const body = Readable.toWeb(createReadStream(file.full, { start, end })) as ReadableStream<Uint8Array>;
  return new Response(body, {
    status: range ? 206 : 200,
    headers: {
      "Content-Type": file.type,
      "Content-Length": String(end - start + 1),
      "Accept-Ranges": "bytes",
      "Cache-Control": "private, max-age=300",
      "X-Content-Type-Options": "nosniff",
      ...(range && { "Content-Range": `bytes ${start}-${end}/${file.size}` }),
    },
  });
}

const MAX_UPLOAD = 200 * 1024 * 1024; // jak proxyClientMaxBodySize w next.config.ts

/** Gotowa rolka, plansza albo własny plik z Planera. Treść zapytania to sam plik. */
export async function POST(req: Request) {
  const no = await denied();
  if (no) return no;
  // W internecie pliki idą prosto do zasobnika (./adres).
  if (!planFolderEnabled()) return new Response("Nie ma takiej strony.", { status: 404 });
  const fail = (message: string, status: number) => Response.json({ ok: false, message }, { status });
  // Zwykły formularz z obcej strony nie wyśle takiego nagłówka.
  if (!/^(image|video)\//.test(req.headers.get("content-type") ?? "")) return fail("To nie jest zdjęcie ani film.", 415);
  const size = Number(req.headers.get("content-length"));
  if (!size) return fail("Plik jest pusty.", 400);
  if (size > MAX_UPLOAD) return fail("Plik jest za duży. Najwyżej 200 MB.", 413);
  const q = new URL(req.url).searchParams;
  const wanted = q.get("rodzaj");
  // Gotowa rolka, plansza albo plik, który osoba sama wybrała w poście. Do „Materiały” aplikacja niczego nie dokłada.
  if (wanted !== "rolka" && wanted !== "grafika" && wanted !== "dodane") return fail("Nieznany rodzaj pliku.", 403);
  const name = safeMediaName(q.get("nazwa") ?? "");
  if (!name) return fail("Wybierz zdjęcie JPG, PNG, WebP albo film MP4, MOV, WebM.", 400);
  const data = new Uint8Array(await req.arrayBuffer());
  if (data.length !== size) return fail("Plik nie wczytał się w całości. Spróbuj ponownie.", 400);
  if (!looksLikeMedia(name, data)) return fail("Zawartość pliku nie zgadza się z jego nazwą. Zapisz go jeszcze raz jako JPG albo MP4.", 400);
  const result = await addMedia(q.get("miesiac") ?? "", wanted, name, data);
  return Response.json(result, { status: result.ok ? 200 : 400 });
}
