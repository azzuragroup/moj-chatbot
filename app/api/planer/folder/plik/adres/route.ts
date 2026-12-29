import { z } from "zod";
import { getCurrentUser } from "@/lib/supabase/server";
import { isAdminEmail } from "@/lib/admin";
import { safeMediaName } from "@/lib/contentPlanCore";
import { copyFromMonth, uploadTicket } from "@/lib/planCloud";

const month = z.string().min(1).max(60);
const file = z.string().min(1).max(300);
/** Wgrać można gotową rolkę, planszę albo plik, który osoba sama wybrała w poście. */
const schema = z.union([
  z.strictObject({ miesiac: month, rodzaj: z.enum(["rolka", "grafika", "dodane"]), nazwa: file, rozmiar: z.number().int().positive() }),
  // Kopia pliku, który już jest w zasobniku, z wcześniejszego miesiąca.
  z.strictObject({ miesiac: month, nazwa: file, zMiesiaca: month }),
]);

/** Wersja online: jednorazowy adres, pod który przeglądarka wgrywa plik prosto do prywatnego zasobnika. */
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return new Response("Brak dostępu. Zaloguj się.", { status: 401 });
  if (!isAdminEmail(user.email)) return new Response("Brak dostępu.", { status: 403 });
  if (!req.headers.get("content-type")?.startsWith("application/json")) return Response.json({ ok: false, message: "Nieprawidłowe zapytanie." }, { status: 415 });
  const parsed = schema.safeParse(await req.json().catch(() => null));
  const name = parsed.success ? safeMediaName(parsed.data.nazwa) : null;
  if (!parsed.success || !name) return Response.json({ ok: false, message: "Wybierz zdjęcie JPG, PNG, WebP albo film MP4, MOV, WebM." }, { status: 400 });
  const d = parsed.data;
  const result = "zMiesiaca" in d ? await copyFromMonth(d.miesiac.normalize("NFC"), d.zMiesiaca.normalize("NFC"), name) : await uploadTicket(d.miesiac.normalize("NFC"), name, d.rozmiar);
  return Response.json(result, { status: result.ok ? 200 : 400 });
}
