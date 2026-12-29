import { z } from "zod";
import { getCurrentUser } from "@/lib/supabase/server";
import { isAdminEmail } from "@/lib/admin";
import { planFolderEnabled } from "@/lib/planFolder";
import { syncStep } from "@/lib/planSync";

/** Jeden krok synchronizacji folderu z wersją online. Tylko na komputerze (localhost), tylko administrator. */
let running = false;

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return new Response("Brak dostępu. Zaloguj się.", { status: 401 });
  if (!planFolderEnabled()) return new Response("Nie ma takiej strony.", { status: 404 });
  if (!isAdminEmail(user.email)) return new Response("Brak dostępu.", { status: 403 });
  // Wymagany JSON: zwykły formularz z obcej strony go nie wyśle.
  if (!req.headers.get("content-type")?.startsWith("application/json")) return Response.json({ ok: false, message: "Nieprawidłowe zapytanie." }, { status: 415 });
  const parsed = z.strictObject({ etap: z.enum(["plany", "wszystko"]) }).safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ ok: false, message: "Nieprawidłowe dane." }, { status: 400 });
  if (running) return Response.json({ ok: false, message: "Synchronizacja już trwa w innym oknie." }, { status: 409 });
  running = true;
  try {
    return Response.json({ ok: true, ...(await syncStep(parsed.data.etap)) });
  } catch (e) {
    return Response.json({ ok: false, message: e instanceof Error ? e.message : "Synchronizacja się nie udała." }, { status: 502 });
  } finally {
    running = false;
  }
}
