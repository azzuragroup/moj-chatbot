import { getCurrentUser, getUserDb } from "@/lib/supabase/server";
import { isAdminEmail } from "@/lib/admin";
import { searchKnowledgeBase } from "@/lib/knowledge";
import { parseTriageRequest, type TriageResponse } from "@/lib/emailTriageCore";
import { runTriage } from "@/lib/emailTriage";
import { checkRateLimit, limitJsonResponse } from "@/lib/rateLimit";

// Do 10 maili, każdy osobnym wywołaniem modelu (wszystkie naraz) – razem najwyżej ok. 55 s.
export const maxDuration = 60;

const CONFIG_MESSAGE = "Brak konfiguracji serwera: uzupełnij OPENROUTER_API_KEY i OPENROUTER_MODEL.";

function reply(body: TriageResponse, status = 200) {
  return Response.json(body, { status });
}

export async function POST(req: Request) {
  // Zweryfikowana sesja Supabase (getClaims) – bez niej 401, zanim wywołamy model.
  const user = await getCurrentUser();
  if (!user) {
    return new Response("Brak dostępu. Zaloguj się.", { status: 401 });
  }
  // Limit wywołań: zaraz po logowaniu, przed walidacją – odrzucona próba też zużywa limit.
  const limit = await checkRateLimit(user, "/api/email-triage", process.env.OPENROUTER_MODEL);
  if (!limit.ok) return limitJsonResponse(limit);

  let body: unknown = null;
  try {
    body = await req.json();
  } catch {}
  const request = parseTriageRequest(body);
  if (!request.ok) return reply({ ok: false, message: request.error }, 400);

  const apiKey = process.env.OPENROUTER_API_KEY;
  const modelId = process.env.OPENROUTER_MODEL;
  if (!apiKey || !modelId) return reply({ ok: false, message: CONFIG_MESSAGE }, 503);

  // Baza wiedzy klientem zalogowanej osoby (jej sesja z ciasteczek) – RLS i match_chunks
  // zwracają tylko jej dokumenty. Ta sama funkcja co narzędzie searchKnowledge w czacie.
  const db = await getUserDb();
  // req.signal: gdy użytkownik zamknie stronę, wywołania modelu są przerywane.
  // Wynik to wyłącznie tekst do przeczytania – endpoint niczego nie wysyła.
  const karty = await runTriage(request.emails, { apiKey, modelId }, req.signal, {
    search: (query, signal) => searchKnowledgeBase(db, query, signal, limit.usage, isAdminEmail(user.email)),
    usage: limit.usage,
  });
  return reply({ ok: true, karty });
}
