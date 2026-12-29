import { APICallError, NoImageGeneratedError, generateImage, tool } from "ai";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { BRAND_ASPECT_RATIO, BRAND_NAME, buildBrandedPrompt } from "./brand";
import {
  describeModelError,
  imageToolSpec,
  generationIdFrom,
  modelFromGenerationStats,
  reportedModel,
} from "./images";

// Nano Banana 3 (Google, grudzień 2026): najbardziej realistyczny i o połowę tańszy od Nano Banana 2.
export const IMAGE_MODEL = "google/gemini-nano-banana-3";

import type { ImageResult } from "./images";
import type { UsageRecorder } from "./rateLimitCore";
import { produktPoSlugu, produktyZPytania } from "./catalogData";
import { productPhoto } from "./productPhoto";

/**
 * Limit przed płatnym obrazem (checkRateLimit w czacie): zgoda z rejestrem użycia albo komunikat odmowy.
 */
export type ImageLimitCheck = () => Promise<{ ok: true; usage?: UsageRecorder } | { ok: false; message: string }>;

/** Pyta OpenRouter o statystyki wywołania. Dane mogą pojawić się z opóźnieniem. */
async function modelFromStats(apiKey: string, id: string) {
  // Statystyki pojawiają się z opóźnieniem: czekamy 1, 2, 3 i 4 s (razem ok. 10 s).
  for (let attempt = 0; attempt < 4; attempt++) {
    await new Promise((r) => setTimeout(r, (attempt + 1) * 1000));
    try {
      const res = await fetch(
        `https://openrouter.ai/api/v1/generation?${new URLSearchParams({ id })}`,
        { headers: { Authorization: `Bearer ${apiKey}` }, signal: AbortSignal.timeout(3000) },
      );
      if (res.ok) {
        const model = modelFromGenerationStats(await res.json());
        if (model) return model;
      }
      console.info("[obraz] statystyki wywołania", { proba: attempt + 1, status: res.status });
    } catch {}
  }
  return undefined;
}

const REFERENCE_NOTE =
  "Załączone zdjęcie pokazuje produkt, o który chodzi. Zachowaj jego wygląd, kolor, fakturę i opakowanie z etykietą dokładnie tak jak na zdjęciu, a zmień otoczenie i ujęcie.";

/** Zdjęcie ze strony firmy, gdy opis mówi o jednym produkcie z katalogu. */
export async function referenceFor(opis: string): Promise<Uint8Array | undefined> {
  const slugs = produktyZPytania(opis);
  const product = slugs.length === 1 ? produktPoSlugu(slugs[0]) : undefined;
  return product && (await productPhoto(product, false))?.data;
}

/** Generuje obraz w stylu marki. Nigdy nie rzuca błędu. */
export async function generateBrandedImage(
  prompt: string,
  apiKey: string,
  aspectRatio: `${number}:${number}` = BRAND_ASPECT_RATIO,
  usage?: UsageRecorder,
  // reference: zdjęcie wzorcowe produktu; ready: polecenie jest już gotowe, bez doklejania stylu marki.
  extra: { reference?: Uint8Array; resolution?: "1K" | "2K"; ready?: boolean } = {},
): Promise<ImageResult> {
  // Biblioteka podaje dla obrazów tylko nazwę, o którą prosiliśmy. Faktyczny
  // model bierzemy z odpowiedzi API: z pola "model" albo ze statystyk wywołania.
  let apiModel: string | undefined;
  let generationId: string | undefined;
  let providerName: string | undefined;
  const openrouter = createOpenRouter({
    apiKey,
    fetch: async (input, init) => {
      const res = await fetch(input, init);
      try {
        const json = await res.clone().json();
        apiModel = reportedModel(json);
        generationId = generationIdFrom(res.headers, json);
        providerName = res.headers.get("x-provider-name") ?? undefined;
        // Diagnostyka: tylko nazwy nagłówków i pól, bez wartości i bez danych obrazu.
        console.info("[obraz] odpowiedź API", {
          status: res.status,
          naglowki: [...res.headers.keys()],
          pola: json && typeof json === "object" ? Object.keys(json) : [],
          model: apiModel ?? null,
          generationId: generationId ? "jest" : "brak",
        });
      } catch {}
      return res;
    },
  });

  const text = extra.ready ? prompt : `${buildBrandedPrompt(prompt)}${extra.reference ? `\n\n${REFERENCE_NOTE}` : ""}`;
  try {
    const { image, usage: imageUsage } = await generateImage({
      model: openrouter.imageModel(IMAGE_MODEL),
      prompt: extra.reference ? { text, images: [extra.reference] } : text,
      aspectRatio,
      abortSignal: AbortSignal.timeout(75_000),
      ...(extra.resolution && { providerOptions: { openrouter: { resolution: extra.resolution } } }),
    });
    // Rejestr użycia: tokeny z informacji o użyciu, którą zwraca AI SDK (dostawca może ich nie podać → 0).
    await usage?.add(IMAGE_MODEL, imageUsage);
    if (!apiModel && generationId && !extra.ready) apiModel = await modelFromStats(apiKey, generationId);
    return {
      ok: true,
      url: `data:${image.mediaType};base64,${image.base64}`,
      mediaType: image.mediaType,
      modelId: apiModel ?? null,
      provider: providerName ?? null,
      brand: BRAND_NAME,
    };
  } catch (error) {
    if (NoImageGeneratedError.isInstance(error)) {
      return { ok: false, message: "Model nie wygenerował obrazu. Spróbuj innego opisu." };
    }
    if (APICallError.isInstance(error)) {
      // Diagnostyka: status i komunikat dostawcy (bez klucza i bez treści obrazu).
      console.info("[obraz] błąd API", { status: error.statusCode, komunikat: error.message });
      return {
        ok: false,
        message: describeModelError(error.statusCode, `${error.message} ${error.responseBody ?? ""}`, "image"),
      };
    }
    console.info("[obraz] inny błąd", { komunikat: error instanceof Error ? error.message : String(error) });
    return { ok: false, message: describeModelError(undefined, undefined, "image") };
  }
}

/**
 * Narzędzie generowania obrazu dla czatu. Plik trafia do przeglądarki,
 * a do modelu wraca tylko krótki tekst (toModelOutput).
 */
export function createImageTool(apiKey: string, checkLimit?: ImageLimitCheck) {
  return tool({
    description: imageToolSpec.description,
    inputSchema: imageToolSpec.inputSchema,
    execute: async ({ opis }: { opis: string }): Promise<ImageResult> => {
      // Limit wywołań: obraz to płatna usługa – sprawdzamy przed wywołaniem modelu obrazów.
      const gate: Awaited<ReturnType<ImageLimitCheck>> = checkLimit ? await checkLimit() : { ok: true };
      if (!gate.ok) return { ok: false, message: gate.message };
      return generateBrandedImage(opis, apiKey, BRAND_ASPECT_RATIO, gate.usage, { reference: await referenceFor(opis) });
    },
    toModelOutput: ({ output }) => imageToolSpec.toModelOutput({ output }),
  });
}
