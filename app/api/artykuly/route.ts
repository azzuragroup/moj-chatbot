import { mentionsOmittedBrand, OMITTED_ANSWER } from "@/lib/omittedBrands";
import { isAdminEmail } from "@/lib/admin";
import { chooseGraphics, writeArticle, writeSchema } from "@/lib/articles";
import { CHAT_BLOCKED, CHAT_FAKE_APPROVAL, findBlockedPhrase, findFakeApproval } from "@/lib/blockedPhrases";
import { collectStrings } from "@/lib/outputGuard";
import { checkRateLimit, limitJsonResponse } from "@/lib/rateLimit";
import { logSecurityEvent } from "@/lib/securityEvents";
import { getCurrentUser, getUserDb } from "@/lib/supabase/server";

export const maxDuration = 90; // dobór grafik ogląda do 24 zdjęć i trwa najdłużej

/** Pisanie artykułu na bloga: plan, dwie części tekstu i dobór grafik (każde zapytanie to jedno wywołanie modelu). */
export async function POST(req: Request) {
  // Zweryfikowana sesja Supabase (getClaims) – bez niej 401, zanim dotkniemy bazy albo modelu.
  const user = await getCurrentUser();
  if (!user) return new Response("Brak dostępu. Zaloguj się.", { status: 401 });
  // Limit wywołań: przed walidacją.
  const limit = await checkRateLimit(user, "/api/artykuly", process.env.OPENROUTER_MODEL);
  if (!limit.ok) return limitJsonResponse(limit);

  const parsed = writeSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ ok: false, message: parsed.error.issues[0]?.message ?? "Nieprawidłowe dane." }, { status: 400 });
  }
  // Ta sama kontrola wejścia co w czacie, także dla wklejonego artykułu i planu z przeglądarki.
  const body = parsed.data;
  const input = collectStrings(body.tryb === "grafiki" ? { ...body, zdjecia: body.zdjecia.map((z) => z.plik) } : body).join("\n");
  const phrase = findBlockedPhrase(input);
  if (phrase || findFakeApproval(input)) {
    await logSecurityEvent(user, "odrzucone wejście", "pisanie artykułu (/api/artykuly)");
    return Response.json({ ok: false, message: phrase ? CHAT_BLOCKED : CHAT_FAKE_APPROVAL }, { status: 400 });
  }

  if (mentionsOmittedBrand(input)) return Response.json({ ok: false, message: OMITTED_ANSWER }, { status: 400 });

  const apiKey = process.env.OPENROUTER_API_KEY;
  const modelId = process.env.OPENROUTER_MODEL;
  if (!apiKey || !modelId) {
    return Response.json({ ok: false, message: "Brak konfiguracji serwera: uzupełnij OPENROUTER_API_KEY i OPENROUTER_MODEL." }, { status: 500 });
  }
  if (body.tryb === "grafiki") return chooseGraphics(body, { apiKey, modelId }, limit.usage);
  return writeArticle(body, { apiKey, modelId, db: await getUserDb(), trustOwn: isAdminEmail(user.email) }, limit.usage);
}
