import { z } from "zod";
import { mentionsOmittedBrand } from "@/lib/omittedBrands";
import { proposeTopics, topicSchema } from "@/lib/articles";
import { MAX_TOPICS } from "@/lib/articlesCore";
import { findBlockedPhrase, findFakeApproval } from "@/lib/blockedPhrases";
import { collectStrings } from "@/lib/outputGuard";
import { checkRateLimit, limitJsonResponse } from "@/lib/rateLimit";
import { getCurrentUser, getUserDb } from "@/lib/supabase/server";
import { COLUMNS, dbError } from "@/lib/topicsDb";

export const maxDuration = 60;

const bodySchema = z.strictObject({ miesiac: topicSchema.shape.miesiac.min(7) });

/** Dziesięć propozycji tematów na miesiąc (jedno wywołanie modelu). Zatwierdza je osoba, zapis idzie jej klientem (RLS). */
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return new Response("Brak dostępu. Zaloguj się.", { status: 401 });
  const limit = await checkRateLimit(user, "/api/artykuly/propozycje", process.env.OPENROUTER_MODEL);
  if (!limit.ok) return limitJsonResponse(limit);
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ ok: false, message: "Wybierz miesiąc." }, { status: 400 });
  const { miesiac } = parsed.data;

  const db = await getUserDb();
  if (!db) return dbError(null, "wczytać tematów");
  const { data, error } = await db.from("article_topics").select(COLUMNS).order("id").limit(MAX_TOPICS * 2);
  if (error) return dbError(error, "wczytać tematów");
  if (data.length + 10 > MAX_TOPICS * 2) return Response.json({ ok: false, message: "Lista tematów jest pełna. Usuń te, których już nie potrzebujesz." }, { status: 400 });

  const apiKey = process.env.OPENROUTER_API_KEY;
  const modelId = process.env.OPENROUTER_MODEL;
  if (!apiKey || !modelId) return Response.json({ ok: false, message: "Brak konfiguracji serwera: uzupełnij OPENROUTER_API_KEY i OPENROUTER_MODEL." }, { status: 500 });
  // Temat ze zwrotem z listy zakazanych nie trafia do modelu.
  const clean = data.filter(({ artykul: _, ...t }) => ((text) => !findBlockedPhrase(text) && !mentionsOmittedBrand(text) && !findFakeApproval(text))(collectStrings(t).join("\n")));
  const result = await proposeTopics(clean, miesiac, { apiKey, modelId }, limit.usage);
  if (result instanceof Response) return result;

  // Najpierw nowe, bo tu wyjdzie brak aktualizacji tabeli. Potem poprzednie propozycje wracają na listę.
  const added = await db.from("article_topics").upsert(result.nowe, { onConflict: "user_id,tytul", ignoreDuplicates: true });
  if (added.error) return dbError(added.error, "zapisać propozycji");
  const old = data.filter((t) => t.status === "propozycja" && t.miesiac === miesiac).map((t) => t.id);
  if (old.length) await db.from("article_topics").update({ status: "do zrobienia", miesiac: "" }).in("id", old);
  for (const { id, ...changes } of result.zListy) {
    const { error: e } = await db.from("article_topics").update(changes).eq("id", id);
    if (e) return dbError(e, "zapisać propozycji");
  }
  return Response.json({ ok: true, zGoogle: result.zGoogle });
}
