import { getCurrentUser, getUserDb } from "@/lib/supabase/server";
import { isAdminEmail } from "@/lib/admin";
import { searchKnowledgeBase } from "@/lib/knowledge";
import { findMission, parseMissionRequest, type MissionResponse } from "@/lib/missionsCore";
import { listMissionRuns, saveMissionRun } from "@/lib/missionRuns";
import { runMission } from "@/lib/missions";
import { checkRateLimit, limitJsonResponse } from "@/lib/rateLimit";

// Misja może trwać do minuty.
export const maxDuration = 60;

const CONFIG_MESSAGE = "Brak konfiguracji serwera: uzupełnij OPENROUTER_API_KEY i OPENROUTER_MODEL.";

function reply(body: MissionResponse, status = 200) {
  return Response.json(body, { status });
}

export async function POST(req: Request) {
  // Zweryfikowana sesja Supabase (getClaims) – bez niej 401, zanim wywołamy model.
  const user = await getCurrentUser();
  if (!user) {
    return new Response("Brak dostępu. Zaloguj się.", { status: 401 });
  }
  // Limit wywołań: zaraz po logowaniu, przed walidacją – odrzucona próba też zużywa limit.
  const limit = await checkRateLimit(user, "/api/misje", process.env.OPENROUTER_MODEL);
  if (!limit.ok) return limitJsonResponse(limit);

  let body: unknown = null;
  try {
    body = await req.json();
  } catch {}
  const request = parseMissionRequest(body);
  if (!request.ok) return reply({ ok: false, message: request.error }, 400);

  const apiKey = process.env.OPENROUTER_API_KEY;
  const modelId = process.env.OPENROUTER_MODEL;
  if (!apiKey || !modelId) return reply({ ok: false, message: CONFIG_MESSAGE }, 503);

  // Niczego nie zapisujemy w bazie i niczego nie wysyłamy – wynik to tekst na ekranie.
  // req.signal: gdy użytkownik zamknie stronę, misja jest przerywana.
  try {
    // Baza wiedzy klientem zalogowanej osoby (jej sesja) – RLS i match_chunks zwracają tylko jej dokumenty.
    // Ta sama funkcja co narzędzie searchKnowledge w czacie; używana przy produktach z oferty Azzura Group.
    const db = await getUserDb();
    const { status, body: result } = await runMission(request.mission, request.pola, { apiKey, modelId }, req.signal, {
      search: (query, signal) => searchKnowledgeBase(db, query, signal, limit.usage, isAdminEmail(user.email)),
      usage: limit.usage,
    });
    // Misje z zapisem (np. „Notatki ze spotkania”): wynik do mission_runs klientem zalogowanej osoby.
    if (result.ok && request.mission.zapisuj) {
      return reply({ ...result, zapisano: await saveMissionRun(db, request.mission.id, request.pola, result) }, status);
    }
    return reply(result, status);
  } catch (error) {
    // Nieoczekiwany błąd – zawsze odpowiedź JSON z komunikatem po polsku, nigdy pusta strona błędu.
    console.error("[misja] nieoczekiwany błąd", (error as Error)?.message);
    return reply({ ok: false, message: "Nie udało się wykonać misji (błąd serwera). Spróbuj ponownie za chwilę." }, 500);
  }
}

/** Ostatnie wykonania misji zalogowanej osoby: GET /api/misje?misja=notatki. */
export async function GET(req: Request) {
  // Najpierw zweryfikowana sesja – bez niej 401, zanim dotkniemy bazy.
  if (!(await getCurrentUser())) {
    return new Response("Brak dostępu. Zaloguj się.", { status: 401 });
  }
  const mission = findMission(new URL(req.url).searchParams.get("misja"));
  if (!mission || !mission.zapisuj) {
    return Response.json({ ok: false, message: "Ta misja nie zapisuje wyników." }, { status: 400 });
  }
  // RLS: klient zalogowanej osoby widzi tylko jej wiersze.
  const runs = await listMissionRuns(await getUserDb(), mission.id);
  if (!runs) return Response.json({ ok: false, message: "Nie udało się wczytać ostatnich wykonań." }, { status: 503 });
  return Response.json({ ok: true, wykonania: runs }, { headers: { "Cache-Control": "no-store" } });
}
