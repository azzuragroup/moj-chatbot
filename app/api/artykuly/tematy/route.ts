import { blogPosts, topicPatchSchema, topicsPostSchema } from "@/lib/articles";
import { MAX_TOPICS } from "@/lib/articlesCore";
import { getCurrentUser, getUserDb } from "@/lib/supabase/server";
import { COLUMNS, OLD_COLUMNS, dbError, needsUpdate } from "@/lib/topicsDb";

/**
 * Lista tematów zalogowanej osoby (tabela article_topics, bez modelu).
 * Wszystko idzie jej klientem, więc RLS pokazuje i zmienia tylko jej wiersze, a user_id wpisuje baza.
 */

const unauthorized = () => new Response("Brak dostępu. Zaloguj się.", { status: 401 });
const bad = (message: string, status = 400) => Response.json({ ok: false, message }, { status });

export async function GET() {
  if (!(await getCurrentUser())) return unauthorized();
  const db = await getUserDb();
  if (!db) return dbError(null, "wczytać tematów");
  const read = (columns: typeof COLUMNS | typeof OLD_COLUMNS) => db.from("article_topics").select(columns).order("id").limit(MAX_TOPICS * 2);
  const [first, wpisy] = await Promise.all([read(COLUMNS), blogPosts()]);
  // Przed aktualizacją tabeli lista ma się dalej wyświetlać.
  const { data, error } = needsUpdate(first.error?.code) ? await read(OLD_COLUMNS) : first;
  return error ? dbError(error, "wczytać tematów") : Response.json({ ok: true, tematy: data, wpisy });
}

/** Dodanie listy. Temat o tym samym tytule: plik ze statusem go aktualizuje, plik bez statusu zostawia bez zmian. */
export async function POST(req: Request) {
  if (!(await getCurrentUser())) return unauthorized();
  const parsed = topicsPostSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return bad(parsed.error.issues[0]?.message ?? "Nieprawidłowe dane.");
  const db = await getUserDb();
  if (!db) return dbError(null, "zapisać tematów");
  const { count, error: countError } = await db.from("article_topics").select("id", { count: "exact", head: true });
  if (countError) return dbError(countError, "zapisać tematów");
  if ((count ?? 0) + parsed.data.tematy.length > MAX_TOPICS * 2) return bad(`Na liście mieści się ${MAX_TOPICS * 2} tematów. Usuń te, których już nie potrzebujesz.`);
  // Miesiąc wybiera aplikacja, więc plik go nie zmienia.
  const rows = [...new Map(parsed.data.tematy.map(({ miesiac: _, ...t }) => [t.tytul, t])).values()];
  const { error } = await db.from("article_topics").upsert(rows, { onConflict: "user_id,tytul", ignoreDuplicates: !parsed.data.zeStatusem });
  return error ? dbError(error, "zapisać tematów") : Response.json({ ok: true });
}

export async function PATCH(req: Request) {
  if (!(await getCurrentUser())) return unauthorized();
  const parsed = topicPatchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return bad(parsed.error.issues[0]?.message ?? "Nieprawidłowe dane.");
  const db = await getUserDb();
  if (!db) return dbError(null, "zapisać zmiany");
  const { id, ...changes } = parsed.data;
  const { data, error } = await db.from("article_topics").update(changes).eq("id", id).select(COLUMNS).maybeSingle();
  if (error) return dbError(error, "zapisać zmiany");
  return data ? Response.json({ ok: true, temat: data }) : bad("Nie ma takiego tematu na liście.", 404);
}

export async function DELETE(req: Request) {
  if (!(await getCurrentUser())) return unauthorized();
  const id = Number(new URL(req.url).searchParams.get("id"));
  if (!Number.isInteger(id) || id < 1) return bad("Nieprawidłowe dane.");
  const db = await getUserDb();
  if (!db) return dbError(null, "usunąć tematu");
  const { error } = await db.from("article_topics").delete().eq("id", id);
  return error ? dbError(error, "usunąć tematu") : Response.json({ ok: true });
}
