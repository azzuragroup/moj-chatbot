import { hasValidBearer } from "@/lib/automationAuth";
import { handleWebhookEvent } from "@/lib/webhook";
import { MAX_WEBHOOK_BODY, parseWebhookEvent } from "@/lib/webhookCore";

/** Tak jak pozostałe endpointy, które wywołują model. */
export const maxDuration = 60;

/**
 * Webhook: zdarzenie z zewnętrznego systemu → notatka dla zespołu w tabeli briefings.
 * Endpoint dla automatu: najpierw sekret z nagłówka Authorization („Bearer ” + WEBHOOK_SECRET),
 * a nie zalogowana osoba. Kolejność: 401 → rozmiar i kształt danych (413/400) → model → zapis.
 * Agent niczego nie wysyła na zewnątrz – reakcja to notatka dla człowieka.
 * To samo event_id drugi raz: 200 z „powtorka: true” i numerem istniejącego wpisu, bez modelu.
 */
export async function POST(req: Request) {
  if (!hasValidBearer(req.headers.get("authorization"), process.env.WEBHOOK_SECRET)) {
    return Response.json({ ok: false, message: "Brak dostępu." }, { status: 401 });
  }

  const raw = await req.text();
  if (raw.length > MAX_WEBHOOK_BODY) {
    return Response.json({ ok: false, message: `Zdarzenie jest za duże (najwyżej ${MAX_WEBHOOK_BODY} znaków).` }, { status: 413 });
  }
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return Response.json({ ok: false, message: "Treść zapytania nie jest poprawnym JSON-em." }, { status: 400 });
  }
  const parsed = parseWebhookEvent(json);
  if (!parsed.ok) return Response.json({ ok: false, message: parsed.message }, { status: 400 });

  const result = await handleWebhookEvent(parsed.event);
  if (!result.ok) return Response.json({ ok: false, message: result.message }, { status: result.status });
  if (result.repeat) {
    // Powtórka: bez modelu i bez nowego wpisu. 200, żeby nadawca nie ponawiał zdarzenia w kółko.
    const { id, status } = result.briefing;
    return Response.json({
      ok: true,
      powtorka: true,
      wpis: id,
      message: `Powtórka: zdarzenie ${parsed.event.event_id} już było – wpis nr ${id}${status === "w toku" ? " (notatka w przygotowaniu)" : ""}. Nie utworzono nowego wpisu.`,
      briefing: result.briefing,
    });
  }
  return Response.json({ ok: true, powtorka: false, wpis: result.briefing.id, briefing: result.briefing });
}
