import { z } from "zod";
import { getCurrentUser, getUserDb } from "@/lib/supabase/server";
import { MAX_CONTENT, MAX_OWN_DOCUMENTS, MAX_TITLE, SPLIT_MODES, isSharedTitle } from "@/lib/chunkingCore";
import { importDocument, shareDocument } from "@/lib/knowledge";
import { isAdminEmail } from "@/lib/admin";
import { DOCUMENT_BLOCKED_HINT, documentBlocked, findBlockedPhrase, findDocumentProblem } from "@/lib/blockedPhrases";
import { checkRateLimit, limitJsonResponse } from "@/lib/rateLimit";
import { logSecurityEvent } from "@/lib/securityEvents";

const requestSchema = z.strictObject({
  title: z
    .string()
    .trim()
    .min(1, "Wpisz tytuł dokumentu.")
    .max(MAX_TITLE, `Tytuł może mieć najwyżej ${MAX_TITLE} znaków.`),
  content: z
    .string()
    .trim()
    .min(1, "Wklej treść dokumentu.")
    .max(MAX_CONTENT, `Treść może mieć najwyżej ${MAX_CONTENT.toLocaleString("pl-PL")} znaków.`),
  replace: z.boolean().default(false),
  mode: z.enum(SPLIT_MODES).default("akapity"),
  /** „Dla wszystkich” – działa tylko u administratora. */
  shared: z.boolean().default(false),
});

/**
 * Import dokumentu do bazy wiedzy. Odpowiedź to strumień linii JSON (NDJSON):
 * najpierw etapy {"stage":"split"|"embed"|"save"}, na końcu wynik {"ok":true,…} albo {"ok":false,…}.
 */
export async function POST(req: Request) {
  // Zweryfikowana sesja Supabase (getClaims) – bez niej 401, zanim dotkniemy bazy albo modelu.
  const user = await getCurrentUser();
  if (!user) {
    return new Response("Brak dostępu. Zaloguj się.", { status: 401 });
  }
  // Własne dokumenty dodaje każda zalogowana osoba, a wspólne tylko administrator (ADMIN_EMAILS) –
  // e-mail z zweryfikowanej sesji, nie z formularza.
  const admin = isAdminEmail(user.email);
  // Limit wywołań (embeddingi to płatna usługa): przed walidacją – odrzucony dokument też zużywa limit.
  const limit = await checkRateLimit(user, "/api/upload", process.env.OPENROUTER_EMBEDDING_MODEL);
  if (!limit.ok) return limitJsonResponse(limit, { hint: "Limit liczy się dla wszystkich funkcji asystenta razem." });

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return Response.json({ ok: false, message: "Nieprawidłowe zapytanie." }, { status: 400 });
  }
  const parsed = requestSchema.safeParse(json);
  if (!parsed.success) {
    return Response.json({ ok: false, message: parsed.error.issues[0]?.message ?? "Nieprawidłowe dane." }, { status: 400 });
  }
  const { shared, ...input } = parsed.data;
  if (!admin && shared) {
    await logSecurityEvent(user, "brak dostępu", "dodawanie wspólnego dokumentu bez uprawnień administratora (/api/upload)");
    return Response.json({ ok: false, message: "Dokument dla wszystkich może dodać tylko administrator." }, { status: 403 });
  }
  if (!admin && isSharedTitle(input.title)) {
    return Response.json(
      { ok: false, message: "Tytuł „Karta techniczna: …” jest dla kart dodanych przez administratora.", hint: "Zmień tytuł, np. na „Moje notatki: BoardeX”." },
      { status: 400 },
    );
  }
  // Walidacja treści: dokument ze zwrotem z listy albo z poleceniem dla asystenta AI nie jest zapisywany.
  const problem = findDocumentProblem(`${parsed.data.title}\n${parsed.data.content}`);
  if (problem) {
    // Zdarzenie bezpieczeństwa: który rodzaj reguły zadziałał, bez treści dokumentu.
    await logSecurityEvent(
      user,
      "odrzucony dokument",
      findBlockedPhrase(`${parsed.data.title}\n${parsed.data.content}`)
        ? "dokument: zwrot z listy prób manipulacji"
        : "dokument: polecenie skierowane do asystenta AI",
    );
    return Response.json({ ok: false, message: documentBlocked(problem), hint: DOCUMENT_BLOCKED_HINT }, { status: 400 });
  }

  // Dokument zapisuje się klientem zalogowanej osoby – user_id ustala baza z jej sesji.
  const db = await getUserDb();
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (obj: unknown) => controller.enqueue(encoder.encode(JSON.stringify(obj) + "\n"));
      try {
        const result = await importDocument(db, { ...input, userId: user.id, maxDocuments: admin ? undefined : MAX_OWN_DOCUMENTS }, (stage) => send({ stage }), limit.usage);
        // Wspólny dokument i karta techniczna: tylko u administratora.
        if (result.ok && admin && (shared || isSharedTitle(result.title)) && !(await shareDocument(result.id, user.id, true))) {
          result.warning = [result.warning, "Dokument jest zapisany, ale na razie widzisz go tylko Ty. Kliknij „Udostępnij wszystkim” na liście poniżej."]
            .filter(Boolean)
            .join(" ");
        }
        // Podpowiedzi o konfiguracji serwera są dla administratora, nie dla pozostałych osób.
        if (!result.ok && !admin && result.stage === "embed") result.hint = "Spróbuj ponownie za chwilę. Jeśli to się powtarza, napisz do administratora.";
        send(result);
      } catch (err) {
        console.error("[baza wiedzy] nieoczekiwany błąd importu", err instanceof Error ? err.name : "");
        send({ ok: false, stage: "save", message: "Wystąpił nieoczekiwany błąd serwera.", hint: "Spróbuj ponownie za chwilę." });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" } });
}
