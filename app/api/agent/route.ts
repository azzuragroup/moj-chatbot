import type { UIMessage } from "ai";
import { getCurrentUser, getUserDb } from "@/lib/supabase/server";
import { hasOnlyChatRoles, limitChatHistory, parseAnalyzeRequest } from "@/lib/input";
import { validateChatFiles } from "@/lib/images";
import { runAnalyze, runChat } from "@/lib/agent";
import { parseConversationId } from "@/lib/chatPersistence";
import { chatRejectionReason, checkChatMessage } from "@/lib/blockedPhrases";
import { logSecurityEvent } from "@/lib/securityEvents";
import { checkRateLimit, limitTextResponse } from "@/lib/rateLimit";

export const maxDuration = 60;

function getConfig() {
  const apiKey = process.env.OPENROUTER_API_KEY;
  const modelId = process.env.OPENROUTER_MODEL;
  return apiKey && modelId ? { apiKey, modelId } : null;
}

const CONFIG_MESSAGE =
  "Brak konfiguracji serwera: uzupełnij OPENROUTER_API_KEY i OPENROUTER_MODEL.";

export async function POST(req: Request) {
  // Zweryfikowana sesja Supabase (getClaims) – bez niej 401, zanim dotkniemy bazy albo modelu.
  const user = await getCurrentUser();
  if (!user) {
    return new Response("Brak dostępu. Zaloguj się.", { status: 401 });
  }
  // Limit wywołań: zaraz po logowaniu, przed walidacją – odrzucona próba też zużywa limit.
  const limit = await checkRateLimit(user, "/api/agent", process.env.OPENROUTER_MODEL);
  if (!limit.ok) return limitTextResponse(limit);

  let body: Record<string, unknown> | null = null;
  try {
    const json = await req.json();
    if (json && typeof json === "object" && !Array.isArray(json)) body = json;
  } catch {}
  if (!body) return new Response("Nieprawidłowe zapytanie.", { status: 400 });

  const { mode, ...rest } = body;

  if (mode === "chat") {
    const messages = rest.messages as UIMessage[];
    if (!Array.isArray(messages) || messages.length === 0 || !hasOnlyChatRoles(messages)) {
      return new Response("Nieprawidłowe zapytanie.", { status: 400 });
    }
    // Walidacja wejścia: ostatnia wiadomość musi być od użytkownika, niepusta, do 4000 znaków
    // i bez typowych prób manipulacji. Odrzucona – model nie jest wywoływany.
    const last = messages[messages.length - 1];
    if (last?.role !== "user") return new Response("Nieprawidłowe zapytanie.", { status: 400 });
    const inputError = checkChatMessage(last);
    if (inputError) {
      // Zdarzenie bezpieczeństwa: sam powód, bez treści wiadomości.
      const reason = chatRejectionReason(last);
      if (reason) await logSecurityEvent(user, "odrzucone wejście", reason);
      return new Response(inputError, { status: 400 });
    }
    const fileError = validateChatFiles(messages);
    if (fileError) return new Response(fileError, { status: 400 });
    const config = getConfig();
    if (!config) return new Response(CONFIG_MESSAGE, { status: 500 });
    // req.signal: gdy użytkownik kliknie Stop, przeglądarka zrywa połączenie,
    // a model i narzędzia przestają pracować (nie płacimy za resztę).
    // Rozmowa zapisuje się klientem zalogowanej osoby (jej sesja z ciasteczek) – user_id
    // ustala baza z tej sesji, nigdy z treści zapytania ani od modelu.
    const db = await getUserDb();
    return runChat(db, limitChatHistory(messages), config, req.signal, parseConversationId(rest.conversationId), user, limit.usage);
  }

  if (mode === "analyze") {
    const request = parseAnalyzeRequest(rest);
    if (!request.ok) return new Response(request.error, { status: 400 });
    const config = getConfig();
    if (!config) {
      return Response.json(
        { ok: false, kind: "config", message: CONFIG_MESSAGE, issues: [] },
        { status: 503 },
      );
    }
    return runAnalyze(request.message, config, { usage: limit.usage, user });
  }

  return new Response('Nieznany tryb. Użyj mode "chat" albo "analyze".', { status: 400 });
}
