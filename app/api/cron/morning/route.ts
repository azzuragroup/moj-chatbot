import { hasValidBearer } from "@/lib/automationAuth";
import { createBriefing } from "@/lib/briefing";
import { parseSimulatedOutages } from "@/lib/briefingCore";

/** Tak jak pozostałe endpointy, które wywołują model. */
export const maxDuration = 60;

/**
 * Bez pamięci podręcznej: każde wywołanie tworzy nowy briefing. W Next.js 16 GET w Route Handler
 * nie jest buforowany domyślnie, a odczyt nagłówka i tak wymusza wykonanie przy żądaniu.
 * 'force-dynamic' mówi to wprost (docs: guides/caching-without-cache-components).
 */
export const dynamic = "force-dynamic";

/**
 * Poranny briefing z harmonogramu (Vercel Cron, vercel.json: codziennie o 5:00 UTC).
 * Endpoint dla automatu: najpierw sekret z nagłówka Authorization („Bearer ” + CRON_SECRET),
 * a nie zalogowana osoba. Bez niego 401 – zanim pobierzemy dane albo wywołamy model.
 */
export async function GET(req: Request) {
  if (!hasValidBearer(req.headers.get("authorization"), process.env.CRON_SECRET)) {
    return Response.json({ ok: false, message: "Brak dostępu." }, { status: 401 });
  }

  // Vercel Cron dodaje nagłówek x-vercel-cron-schedule. Bez niego to wywołanie ręczne
  // (np. npm run briefing:test / briefing:prod). Nagłówek służy tylko do opisu – dostępu pilnuje sekret.
  const trigger = req.headers.has("x-vercel-cron-schedule") ? "cron" : "ręcznie";
  // Symulowana awaria źródła (np. „kursy”) – tylko w trybie deweloperskim (npm run dev).
  // Na produkcji (Vercel, next start) NODE_ENV to „production”, więc nagłówek jest ignorowany.
  const outages =
    process.env.NODE_ENV === "development" ? parseSimulatedOutages(req.headers.get("x-symuluj-awarie")) : [];
  const result = await createBriefing(trigger, outages);
  if (!result.ok) {
    return Response.json({ ok: false, message: result.message, briefing: result.briefing ?? null }, { status: result.status });
  }
  return Response.json({ ok: true, briefing: result.briefing });
}
