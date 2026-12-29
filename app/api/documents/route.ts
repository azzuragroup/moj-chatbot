import { z } from "zod";
import { getCurrentUser, getUserDb } from "@/lib/supabase/server";
import { deleteDocument, listDocuments, shareDocument } from "@/lib/knowledge";
import { isAdminEmail } from "@/lib/admin";
import { logSecurityEvent } from "@/lib/securityEvents";

/** Lista dokumentów, które osoba może czytać: własne i wspólne. */
export async function GET() {
  // Najpierw sesja: bez logowania nie czytamy bazy.
  const user = await getCurrentUser();
  if (!user) return new Response("Brak dostępu. Zaloguj się.", { status: 401 });
  // Klient zalogowanej osoby: RLS pokazuje jej dokumenty i wspólne.
  const documents = await listDocuments(await getUserDb(), user.id);
  if (!documents) return Response.json({ ok: false, message: "Nie udało się wczytać listy dokumentów." }, { status: 500 });
  return Response.json({ ok: true, documents });
}

const id = z.number().int().positive();
const actionSchema = z.discriminatedUnion("mode", [
  z.strictObject({ mode: z.literal("delete"), id }),
  z.strictObject({ mode: z.literal("share"), id, shared: z.boolean() }),
]);

/** Usunięcie własnego dokumentu (każda osoba) albo zmiana jego widoczności (tylko administrator). */
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return new Response("Brak dostępu. Zaloguj się.", { status: 401 });
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return Response.json({ ok: false, message: "Nieprawidłowe zapytanie." }, { status: 400 });
  }
  const parsed = actionSchema.safeParse(json);
  if (!parsed.success) return Response.json({ ok: false, message: "Nieprawidłowe dane." }, { status: 400 });

  if (parsed.data.mode === "share") {
    if (!isAdminEmail(user.email)) {
      await logSecurityEvent(user, "brak dostępu", "udostępnianie dokumentu bez uprawnień administratora (/api/documents)");
      return Response.json({ ok: false, message: "Dokument może udostępnić tylko administrator." }, { status: 403 });
    }
    const changed = await shareDocument(parsed.data.id, user.id, parsed.data.shared);
    if (!changed) return Response.json({ ok: false, message: "Nie udało się zmienić widoczności dokumentu. Spróbuj ponownie." }, { status: 500 });
    return Response.json({ ok: true });
  }

  // Cudzy dokument RLS „nie widzi” – usunie się 0 wierszy i odpowiemy 404.
  const result = await deleteDocument(await getUserDb(), parsed.data.id);
  if (!result.ok) return Response.json({ ok: false, message: "Nie udało się usunąć dokumentu. Spróbuj ponownie." }, { status: 500 });
  if (result.deleted === 0) return Response.json({ ok: false, message: "Tego dokumentu już nie ma w bazie." }, { status: 404 });
  return Response.json({ ok: true });
}
