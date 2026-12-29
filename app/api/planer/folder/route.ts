import type { ZodType } from "zod";
import { getCurrentUser } from "@/lib/supabase/server";
import { canEditPlan, isAdminEmail } from "@/lib/admin";
import { changesSchema, draftsSchema, newPostSchema, removePostSchema } from "@/lib/contentPlanCore";
import * as cloud from "@/lib/planCloud";
import * as folder from "@/lib/planFolder";

/** Na komputerze plan z folderu, w internecie z Supabase. */
const store = () => (folder.planFolderEnabled() ? folder : cloud);

/**
 * Plan miesiąca z folderu Azzura-Studio (na komputerze) albo z Supabase (w internecie).
 * GET: posty, lista miesięcy i nowe materiały. PATCH: treść, termin, profil i zatwierdzenie postów.
 * PUT: szkice rozpisanego miesiąca (zakłada plan, gdy go nie ma). POST: nowa rolka. DELETE: usunięcie rolki dodanej w Planerze (pliki zostają).
 * Bez modelu. Niczego nie publikuje.
 */
async function denied() {
  const user = await getCurrentUser();
  if (!user) return new Response("Brak dostępu. Zaloguj się.", { status: 401 });
  // Folder na komputerze: tylko administrator. Plan online: także osoby z PLANNER_EMAILS.
  if (!(folder.planFolderEnabled() ? isAdminEmail(user.email) : canEditPlan(user.email))) return Response.json({ ok: false, off: true, message: "" }, { status: 403 });
  return null;
}

export async function GET(req: Request) {
  const no = await denied();
  if (no) return no;
  const result = await store().loadMonth(new URL(req.url).searchParams.get("miesiac"));
  return Response.json(result, { headers: { "Cache-Control": "no-store" } });
}

type Saved = { ok: true } | { ok: false; message: string };

async function write<T>(req: Request, schema: ZodType<T>, save: (data: T) => Promise<Saved>) {
  const no = await denied();
  if (no) return no;
  // Wymagany JSON: zwykły formularz z obcej strony go nie wyśle.
  if (!req.headers.get("content-type")?.startsWith("application/json")) {
    return Response.json({ ok: false, message: "Nieprawidłowe zapytanie." }, { status: 415 });
  }
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ ok: false, message: "Nieprawidłowe dane." }, { status: 400 });
  const result = await save(parsed.data);
  return Response.json(result, { status: result.ok ? 200 : 400 });
}

export const PATCH = (req: Request) => write(req, changesSchema, (x) => store().saveChanges(x.miesiac, x.zmiany));
export const POST = (req: Request) => write(req, newPostSchema, (x) => store().createPost(x.miesiac, x.post));
export const PUT = (req: Request) => write(req, draftsSchema, (x) => store().saveDrafts(x.miesiac, x.posty));
export const DELETE = (req: Request) => write(req, removePostSchema, (x) => store().deletePost(x.miesiac, x.id));
