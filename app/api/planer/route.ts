import { getCurrentUser } from "@/lib/supabase/server";
import { buildPlannerPlan, otherProduct, plannerRequestSchema } from "@/lib/planner";
import { runWeekDrafts } from "@/lib/agent";
import { checkRateLimit, limitJsonResponse, type UsageRecorder } from "@/lib/rateLimit";

export const maxDuration = 60;

/**
 * Planer social media.
 * - plan: daty, święta i produkty (bez modelu, darmowe),
 * - produkt: „Inny produkt” (bez modelu),
 * - tydzien: szkice LinkedIn + Instagram dla jednego tygodnia (jedno wywołanie modelu).
 */
export async function POST(req: Request) {
  // Zweryfikowana sesja Supabase (getClaims) – bez niej 401, zanim dotkniemy bazy albo modelu.
  const user = await getCurrentUser();
  if (!user) {
    return new Response("Brak dostępu. Zaloguj się.", { status: 401 });
  }

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return Response.json({ ok: false, message: "Nieprawidłowe zapytanie." }, { status: 400 });
  }
  // Limit wywołań: przed walidacją, ale tylko dla trybów z modelem – plan i „Inny produkt”
  // są darmowe (bez modelu), więc nie zużywają limitu.
  const mode = (json as { mode?: unknown } | null)?.mode;
  let usage: UsageRecorder | undefined;
  if (mode !== "plan" && mode !== "produkt") {
    const limit = await checkRateLimit(user, "/api/planer", process.env.OPENROUTER_MODEL);
    if (!limit.ok) return limitJsonResponse(limit);
    usage = limit.usage;
  }
  const parsed = plannerRequestSchema.safeParse(json);
  if (!parsed.success) {
    return Response.json({ ok: false, message: parsed.error.issues[0]?.message ?? "Nieprawidłowe dane." }, { status: 400 });
  }
  const body = parsed.data;

  if (body.mode === "plan") {
    return Response.json({ ok: true, plan: await buildPlannerPlan(body.miesiac) });
  }
  if (body.mode === "produkt") {
    const produkt = otherProduct(body.miesiac, body.obecny, body.wyklucz);
    return produkt
      ? Response.json({ ok: true, produkt, przygotowano: new Date().toISOString() })
      : Response.json({ ok: false, message: "Brak innych produktów w katalogu." }, { status: 404 });
  }

  const apiKey = process.env.OPENROUTER_API_KEY;
  const modelId = process.env.OPENROUTER_MODEL;
  if (!apiKey || !modelId) {
    return Response.json(
      { ok: false, message: "Brak konfiguracji serwera: uzupełnij OPENROUTER_API_KEY i OPENROUTER_MODEL." },
      { status: 500 },
    );
  }
  return runWeekDrafts(body.posty, { apiKey, modelId }, usage);
}
