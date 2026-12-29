import { getCurrentUser } from "@/lib/supabase/server";
import { canEditPlan } from "@/lib/admin";
import { CHAT_BLOCKED, CHAT_FAKE_APPROVAL, findBlockedPhrase, findFakeApproval } from "@/lib/blockedPhrases";
import { produktPoSlugu } from "@/lib/catalogData";
import { generateBrandedImage, IMAGE_MODEL } from "@/lib/imageGen";
import { mentionsOmittedBrand, OMITTED_ANSWER } from "@/lib/omittedBrands";
import { productImageSchema, productPrompt } from "@/lib/productImageCore";
import { productPhoto, type Photo } from "@/lib/productPhoto";
import { checkRateLimit, limitJsonResponse, type UsageRecorder } from "@/lib/rateLimit";
import { logSecurityEvent } from "@/lib/securityEvents";

export const maxDuration = 90;

const problem = (message: string, status: number) => Response.json({ ok: false, message }, { status });

/** Obraz idzie w częściach, bo zwykła odpowiedź serwera w internecie ma limit 4,5 MB. */
function send({ data, type }: Photo) {
  let at = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(c) {
      if (at >= data.length) return c.close();
      c.enqueue(data.slice(at, (at += 256 * 1024)));
    },
  });
  return new Response(body, { headers: { "Content-Type": type, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}

/**
 * Obraz do posta o produkcie, który nie ma zdjęć.
 * - strona: główne zdjęcie z publicznej strony produktu (bez modelu),
 * - ai: realistyczne zdjęcie w scenie, a wzorem jest zdjęcie ze strony (jedno wywołanie modelu obrazów).
 * Niczego nie zapisuje: plik dodaje do posta przeglądarka, tą samą drogą co własne zdjęcia.
 */
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return new Response("Brak dostępu. Zaloguj się.", { status: 401 });
  if (!canEditPlan(user.email)) return new Response("Brak dostępu.", { status: 403 });
  if (!req.headers.get("content-type")?.startsWith("application/json")) return problem("Nieprawidłowe zapytanie.", 415);
  const json = (await req.json().catch(() => null)) as { tryb?: unknown } | null;

  // Limit przed walidacją, ale tylko tam, gdzie pracuje model.
  let usage: UsageRecorder | undefined;
  if (json?.tryb !== "strona") {
    const limit = await checkRateLimit(user, "/api/planer/obraz", IMAGE_MODEL);
    if (!limit.ok) return limitJsonResponse(limit);
    usage = limit.usage;
  }
  const parsed = productImageSchema.safeParse(json);
  if (!parsed.success) return problem(parsed.error.issues[0]?.message ?? "Nieprawidłowe dane.", 400);
  const body = parsed.data;
  const product = produktPoSlugu(body.slug);
  if (!product) return problem("Nie ma takiego produktu w katalogu.", 404);

  if (body.tryb === "strona") {
    const photo = await productPhoto(product, true);
    return photo ? send(photo) : problem("Na stronie tego produktu nie udało się znaleźć zdjęcia. Wygeneruj obraz albo wgraj własny.", 404);
  }

  const phrase = findBlockedPhrase(body.pomysl);
  if (phrase || findFakeApproval(body.pomysl)) {
    await logSecurityEvent(user, "odrzucone wejście", "opis obrazu w planerze (/api/planer/obraz)");
    return problem(phrase ? CHAT_BLOCKED : CHAT_FAKE_APPROVAL, 400);
  }
  if (mentionsOmittedBrand(body.pomysl)) return problem(OMITTED_ANSWER, 400);
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) return problem("Brak konfiguracji serwera: uzupełnij OPENROUTER_API_KEY.", 500);

  const photo = await productPhoto(product, false);
  const prompt = productPrompt(product, body.pomysl, Math.floor(Math.random() * 100), Boolean(photo));
  const result = await generateBrandedImage(prompt, apiKey, body.pionowy ? "9:16" : "4:5", usage, { ready: true, reference: photo?.data, resolution: "2K" });
  if (!result.ok) return problem(result.message, 502);
  return send({ data: Buffer.from(result.url.slice(result.url.indexOf(",") + 1), "base64"), type: result.mediaType });
}
