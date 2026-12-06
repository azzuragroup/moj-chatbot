import { getCurrentUser } from "@/lib/supabase/server";
import { cardsToPrompt, summaryRequestSchema } from "@/lib/travel";
import { runTravelSummary } from "@/lib/agent";
import { checkRateLimit, limitJsonResponse } from "@/lib/rateLimit";

export const maxDuration = 30;

/** Podsumowanie od agenta (2–3 zdania) na podstawie danych z kart. Płatne wywołanie modelu. */
export async function POST(req: Request) {
  // Zweryfikowana sesja Supabase (getClaims) – bez niej 401, zanim dotkniemy bazy albo modelu.
  const user = await getCurrentUser();
  if (!user) {
    return new Response("Brak dostępu. Zaloguj się.", { status: 401 });
  }
  // Limit wywołań: zaraz po logowaniu, przed walidacją – odrzucona próba też zużywa limit.
  const limit = await checkRateLimit(user, "/api/dashboard/podsumowanie", process.env.OPENROUTER_MODEL);
  if (!limit.ok) return limitJsonResponse(limit);

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return Response.json({ ok: false, message: "Nieprawidłowe zapytanie." }, { status: 400 });
  }
  const parsed = summaryRequestSchema.safeParse(json);
  if (!parsed.success) {
    return Response.json({ ok: false, message: "Nieprawidłowe dane kart." }, { status: 400 });
  }

  const apiKey = process.env.OPENROUTER_API_KEY;
  const modelId = process.env.OPENROUTER_MODEL;
  if (!apiKey || !modelId) {
    return Response.json(
      { ok: false, message: "Brak konfiguracji serwera: uzupełnij OPENROUTER_API_KEY i OPENROUTER_MODEL." },
      { status: 500 },
    );
  }
  return runTravelSummary(cardsToPrompt(parsed.data), { apiKey, modelId }, limit.usage);
}
