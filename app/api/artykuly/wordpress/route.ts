import { mentionsOmittedBrand } from "@/lib/omittedBrands";
import { isAdminEmail } from "@/lib/admin";
import { z } from "zod";
import { articleSchema } from "@/lib/articles";
import { AUTHOR_KEYS, hasAmount, publishProblems } from "@/lib/articlesCore";
import { collectStrings } from "@/lib/outputGuard";
import { findOfferPromises } from "@/lib/outputGuardCore";
import { getCurrentUser } from "@/lib/supabase/server";
import { WordPressError, readyAuthors, sendPost, uploadImage } from "@/lib/wordpress";

export const maxDuration = 60;
const sendSchema = z.strictObject({ autor: z.enum(AUTHOR_KEYS), artykul: articleSchema, publikuj: z.boolean() });
const MAX_IMAGE = 4_000_000;

const fail = (message: string, status: number) => Response.json({ ok: false, message }, { status });

/** Tylko administrator: szkic trafia na firmową stronę. */
async function denied() {
  const user = await getCurrentUser();
  if (!user) return new Response("Brak dostępu. Zaloguj się.", { status: 401 });
  return isAdminEmail(user.email) ? null : fail("Do WordPressa wysyła tylko administrator.", 403);
}

export async function GET() {
  return (await denied()) ?? Response.json({ ok: true, autorzy: readyAuthors() });
}

/** Treść image/webp: jedna grafika do mediów. JSON: cały wpis (szkic albo publikacja). Nic nie dzieje się bez kliknięcia osoby. */
export async function POST(req: Request) {
  const no = await denied();
  if (no) return no;
  const ready = readyAuthors();
  if (!ready.length) return fail("WordPress nie jest jeszcze połączony.", 503);
  try {
    if (req.headers.get("content-type") === "image/webp") {
      const q = new URL(req.url).searchParams;
      const alt = (q.get("alt") ?? "").trim().slice(0, 300);
      if (!alt) return fail("Uzupełnij opis grafiki.", 400);
      if (Number(req.headers.get("content-length")) > MAX_IMAGE) return fail("Grafika jest za duża.", 413);
      const data = new Uint8Array(await req.arrayBuffer());
      const isWebp = data.length <= MAX_IMAGE && Buffer.from(data.subarray(0, 4)).toString() === "RIFF" && Buffer.from(data.subarray(8, 12)).toString() === "WEBP";
      if (!isWebp) return fail("To nie jest grafika WebP.", 400);
      return Response.json({ ok: true, ...(await uploadImage(data, alt)) });
    }
    if (!req.headers.get("content-type")?.startsWith("application/json")) return fail("Nieprawidłowe zapytanie.", 415);
    const parsed = sendSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return fail("Szkic ma brakujące albo za długie pola.", 400);
    const text = collectStrings(parsed.data).join("\n");
    if (mentionsOmittedBrand(text)) return fail("W tekście jest marka, o której nie piszemy. Usuń ją i wyślij ponownie.", 400);
    if (hasAmount(text) || findOfferPromises(text).length) return fail("W tekście jest kwota albo promocja. Usuń ją i wyślij ponownie.", 400);
    const { autor, artykul, publikuj } = parsed.data;
    if (!ready.some((a) => a.klucz === autor)) return fail("Wybierz autora z listy.", 400);
    const [problem] = publikuj ? publishProblems(artykul) : [];
    if (problem) return fail(problem, 400);
    return Response.json({ ok: true, ...(await sendPost(autor, artykul, publikuj)) });
  } catch (error) {
    if (error instanceof WordPressError) return fail(error.message, 502);
    console.error("[wordpress] nieoczekiwany błąd", error instanceof Error ? error.name : "");
    return fail("Nie udało się wysłać szkicu. Spróbuj ponownie.", 502);
  }
}
