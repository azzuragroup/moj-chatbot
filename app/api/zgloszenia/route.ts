import { z } from "zod";
import { MAX_REPORT, REPORTS_PER_HOUR } from "@/lib/reportsCore";
import { getCurrentUser, getUserDb } from "@/lib/supabase/server";

const schema = z.strictObject({
  opis: z.string().trim().min(1, "Napisz krótko, co się nie zgadza.").max(MAX_REPORT, `Opis może mieć najwyżej ${MAX_REPORT} znaków.`),
});

const FAILED = "Nie udało się zapisać zgłoszenia. Spróbuj ponownie za chwilę.";

/**
 * „Zgłoś błąd” pod odpowiedzią czatu. Bez modelu. Zapisujemy tylko opis wpisany przez osobę,
 * jej klientem (RLS, user_id wpisuje baza). Treści rozmowy nie przyjmujemy.
 */
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return new Response("Brak dostępu. Zaloguj się.", { status: 401 });

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ ok: false, message: parsed.error.issues[0]?.message ?? "Nieprawidłowe dane." }, { status: 400 });

  const db = await getUserDb();
  if (!db) return Response.json({ ok: false, message: FAILED }, { status: 500 });
  const hourAgo = new Date(Date.now() - 3_600_000).toISOString();
  const { data: recent, error: countError } = await db.from("answer_reports").select("id").gte("created_at", hourAgo).limit(REPORTS_PER_HOUR);
  if (countError || !recent) {
    console.error("[zgłoszenia] nie udało się sprawdzić limitu", countError?.code);
    return Response.json({ ok: false, message: FAILED }, { status: 500 });
  }
  if (recent.length >= REPORTS_PER_HOUR)
    return Response.json({ ok: false, message: "To już dużo zgłoszeń w ciągu godziny. Spróbuj później." }, { status: 429 });

  const { error } = await db.from("answer_reports").insert({ opis: parsed.data.opis });
  if (error) {
    console.error("[zgłoszenia] nie udało się zapisać", error.code);
    return Response.json({ ok: false, message: FAILED }, { status: 500 });
  }
  return Response.json({ ok: true });
}
