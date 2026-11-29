import { getCurrentUser } from "@/lib/supabase/server";
import { parseTriageRequest, type TriageResponse } from "@/lib/emailTriageCore";
import { runTriage } from "@/lib/emailTriage";

// Do 10 maili, każdy osobnym wywołaniem modelu (wszystkie naraz) – razem najwyżej ok. 55 s.
export const maxDuration = 60;

const CONFIG_MESSAGE = "Brak konfiguracji serwera: uzupełnij OPENROUTER_API_KEY i OPENROUTER_MODEL.";

function reply(body: TriageResponse, status = 200) {
  return Response.json(body, { status });
}

export async function POST(req: Request) {
  // Zweryfikowana sesja Supabase (getClaims) – bez niej 401, zanim wywołamy model.
  if (!(await getCurrentUser())) {
    return new Response("Brak dostępu. Zaloguj się.", { status: 401 });
  }

  let body: unknown = null;
  try {
    body = await req.json();
  } catch {}
  const request = parseTriageRequest(body);
  if (!request.ok) return reply({ ok: false, message: request.error }, 400);

  const apiKey = process.env.OPENROUTER_API_KEY;
  const modelId = process.env.OPENROUTER_MODEL;
  if (!apiKey || !modelId) return reply({ ok: false, message: CONFIG_MESSAGE }, 503);

  // req.signal: gdy użytkownik zamknie stronę, wywołania modelu są przerywane.
  // Wynik to wyłącznie tekst do przeczytania – endpoint niczego nie wysyła.
  const karty = await runTriage(request.emails, { apiKey, modelId }, req.signal);
  return reply({ ok: true, karty });
}
