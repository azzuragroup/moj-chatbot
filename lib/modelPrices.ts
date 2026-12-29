/**
 * Ceny modeli do SZACUNKU kosztów w panelu /admin/dashboard – jedno miejsce do zmiany.
 * Tabela api_usage nie zapisuje kosztu, tylko tokeny, więc koszt = tokeny × cena z tej listy.
 *
 * Źródło: publiczna lista modeli OpenRouter (https://openrouter.ai/api/v1/models),
 * sprawdzone 2026-12-08. Ceny w USD za 1 milion tokenów.
 * Szacunek nie obejmuje opłat poza tokenami (np. wyszukiwanie w internecie: 0,014 USD za zapytanie).
 *
 * Wiersz z kilkoma modelami naraz (np. „embedding, czat”, gdy czat przeszukał bazę wiedzy)
 * ma tokeny zsumowane, więc liczymy go po najwyższej cenie spośród tych modeli – górna granica.
 * Model spoza listy nie ma ceny: panel pomija go w sumie i pokazuje, ile takich wywołań było –
 * nie liczy ich jako zero.
 * Bez importów – testowany bezpośrednio w Node.
 */
export const PRICES_CHECKED_AT = "2026-12-08";
export const PRICE_CURRENCY = "USD";

/** USD za 1 milion tokenów: wejście (prompt) i wyjście (odpowiedź). */
export const MODEL_PRICES: Record<string, { input: number; output: number }> = {
  "google/gemini-3.8-flash": { input: 0.825, output: 4.125 },
  "google/gemini-3.1-flash-image-preview": { input: 0.5, output: 3 },
  "google/gemini-3.1-flash-image": { input: 0.5, output: 3 },
  // Obraz to prawie same tokeny obrazu, liczone drożej niż tekst (sprawdzone 2026-12-29).
  "google/gemini-nano-banana-3": { input: 1.5, output: 30 },
  "openai/text-embedding-3-small": { input: 0.02, output: 0 },
};

/**
 * Cena wiersza: jeden model z cennika albo kilka rozdzielonych przecinkiem – wtedy najwyższa
 * cena wejścia i najwyższa cena wyjścia spośród nich. Choć jeden model spoza listy: brak ceny.
 */
function priceFor(model: string | null | undefined): { input: number; output: number } | undefined {
  const names = (model ?? "").split(",").map((m) => m.trim()).filter(Boolean);
  const prices = names.map((m) => MODEL_PRICES[m]);
  if (prices.length === 0 || prices.some((p) => !p)) return undefined;
  return {
    input: Math.max(...prices.map((p) => p.input)),
    output: Math.max(...prices.map((p) => p.output)),
  };
}

/** Szacowany koszt jednego wywołania w USD albo null, gdy modelu nie ma w cenniku. */
export function estimateCost(model: string | null | undefined, inputTokens: number, outputTokens: number): number | null {
  const tokens = (inputTokens ?? 0) + (outputTokens ?? 0);
  if (tokens === 0) return 0; // brak zużycia – koszt naprawdę zerowy, niezależnie od modelu
  const price = priceFor(model);
  if (!price) return null;
  return (inputTokens * price.input + outputTokens * price.output) / 1_000_000;
}
