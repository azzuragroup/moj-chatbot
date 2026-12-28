import { z } from "zod";
import { getCurrentUser } from "@/lib/supabase/server";
import { isAdminEmail } from "@/lib/admin";
import { safeMediaName } from "@/lib/contentPlanCore";
import { uploadTicket } from "@/lib/planCloud";

const schema = z.strictObject({
  miesiac: z.string().min(1).max(60),
  rodzaj: z.enum(["material", "rolka", "grafika"]),
  nazwa: z.string().min(1).max(300),
  rozmiar: z.number().int().positive(),
});

/** Wersja online: jednorazowy adres, pod który przeglądarka wgrywa plik prosto do prywatnego zasobnika. */
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return new Response("Brak dostępu. Zaloguj się.", { status: 401 });
  if (!isAdminEmail(user.email)) return new Response("Brak dostępu.", { status: 403 });
  if (!req.headers.get("content-type")?.startsWith("application/json")) return Response.json({ ok: false, message: "Nieprawidłowe zapytanie." }, { status: 415 });
  const parsed = schema.safeParse(await req.json().catch(() => null));
  const name = parsed.success ? safeMediaName(parsed.data.nazwa) : null;
  if (!parsed.success || !name) return Response.json({ ok: false, message: "Wybierz zdjęcie JPG, PNG, WebP albo film MP4, MOV, WebM." }, { status: 400 });
  const result = await uploadTicket(parsed.data.miesiac.normalize("NFC"), parsed.data.rodzaj, name, parsed.data.rozmiar);
  return Response.json(result, { status: result.ok ? 200 : 400 });
}
