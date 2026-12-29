import "server-only";
import { APICallError, NoObjectGeneratedError, NoOutputGeneratedError, Output, generateText } from "ai";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { z } from "zod";
import {
  ARTICLE_PROMPT,
  AUTHOR_KEYS,
  DIAGRAM_KINDS,
  GRAPHICS_PROMPT,
  LAYOUTS,
  LAYOUT_NAMES,
  MAX_SOURCE,
  MAX_TOPICS,
  PLAN_TASK,
  DETAIL_KEYS,
  FROM_LIST,
  PROPOSALS,
  PROPOSALS_PROMPT,
  SEEDS,
  freshProposals,
  partLength,
  pickTopics,
  seedsFor,
  PRIORITIES,
  TOPIC_STATUSES,
  arrangeGraphics,
  hasAmount,
  headingsForGraphics,
  keepKnownLinks,
  numbersToCheck,
  partTask,
  postsFromWordPress,
  similarPosts,
  splitSections,
  type BlogPost,
  type DetailKey,
  type Graphics,
  type Layout,
  type TopicInput,
  isWoodTopic, PHOTO_CHOICE,
} from "./articlesCore";
import { mentionsOmittedBrand, OMITTED_ANSWER } from "./omittedBrands";
import { PRODUKTY, produktPoSlugu, produktyZPytania, szukajProduktow } from "./catalogData";
import { describeModelError } from "./images";
import { markDocument, searchKnowledgeBase } from "./knowledge";
import { BLOCKED_ANSWER, collectStrings, leaksInstructions } from "./outputGuard";
import { findOfferPromises } from "./outputGuardCore";
import { productFacts } from "./planner";
import type { UsageRecorder } from "./rateLimit";
import type { UserDb } from "./supabase/server";

// ---------- Dane wejściowe ----------

const line = (max: number) => z.string().trim().max(max);

export const planSchema = z.object({
  uklad: z.enum(LAYOUT_NAMES as [Layout, ...Layout[]]).optional(),
  pomysl: line(400).optional(),
  h1: line(200).min(5),
  metaTytul: line(120).min(5),
  metaOpis: line(400).min(20),
  slug: line(120),
  wstep: line(2500).min(40),
  sekcje: z.array(z.object({ h2: line(200).min(3), co: line(600) })).min(3).max(10),
  pytania: z.array(line(300)).min(3).max(8),
  alty: z.array(line(300)).max(8),
  braki: z.array(line(400)).max(15),
});

const topicFields = {
  tytul: line(200).min(3, "Wpisz temat artykułu."),
  fraza: line(150),
  frazy: line(600),
};

const detailsSchema = z.strictObject(Object.fromEntries(DETAIL_KEYS.map((k) => [k, line(200).optional()])) as Record<DetailKey, z.ZodOptional<ReturnType<typeof line>>>);

export const topicSchema = z.object({
  ...topicFields,
  grupa: line(80),
  status: z.enum(TOPIC_STATUSES),
  link: line(500).refine((v) => !v || /^https?:\/\/\S+$/.test(v), "Link musi zaczynać się od https://"),
  uwagi: line(500),
  priorytet: z.enum(PRIORITIES),
  miesiac: z.string().regex(/^(20\d\d-(0[1-9]|1[0-2]))?$/),
  szczegoly: detailsSchema.nullish(),
});

const diagramSchema = z.object({
  rodzaj: z.enum(DIAGRAM_KINDS),
  tytul: line(120),
  podtytul: line(160),
  h2: line(200),
  alt: line(300),
  karty: z.array(z.object({ duzy: line(24), nazwa: line(60), opis: line(140) })).min(2).max(6),
});

/** Plansza prosto z modelu, bez limitów długości: za długi napis odrzuca jedną planszę, a nie cały dobór. */
const diagramDraft = z.object({
  rodzaj: z.enum(DIAGRAM_KINDS),
  tytul: z.string(),
  podtytul: z.string(),
  h2: z.string(),
  alt: z.string(),
  karty: z.array(z.object({ duzy: z.string(), nazwa: z.string(), opis: z.string() })),
});

/** Zdjęcia do artykułu tylko z folderu „Materiały”. */
const materialPath = line(300).refine((v) => v.normalize("NFC").startsWith("Materiały/") && !v.split("/").includes(".."), "Zdjęcia bierzemy tylko z folderu „Materiały”.");

export const graphicsSchema = z.object({
  zdjecia: z.array(z.object({ plik: materialPath, alt: line(300), h2: line(200) })).max(6),
  schematy: z.array(diagramSchema).max(5),
  kategorie: z.array(line(80)).max(4),
  marki: z.array(line(80)).max(4),
  tagi: z.array(line(80)).max(6),
});

export const articleSchema = z.object({
  fraza: line(150),
  frazy: line(600),
  produkt: line(80).optional(),
  plan: planSchema,
  tekst: line(50_000),
  grafiki: graphicsSchema.optional(),
  wordpress: z
    .object({
      autor: z.enum(AUTHOR_KEYS),
      /** 0 = grafiki już są w WordPressie, a wpisu jeszcze nie ma. */
      id: z.number().int().nonnegative(),
      edycja: line(300).refine((v) => !v || v.startsWith("https://azzuragroup.com/wp-admin/")),
      adres: line(500).refine((v) => !v || v.startsWith("https://azzuragroup.com/")),
      pliki: z.record(z.string().max(4000), z.object({ id: z.number().int().positive(), url: line(500) })),
    })
    .optional(),
});

export const topicsPostSchema = z.strictObject({
  tematy: z.array(topicSchema).min(1, "Nie ma czego zapisać.").max(MAX_TOPICS, `Najwyżej ${MAX_TOPICS} tematów naraz.`),
  zeStatusem: z.boolean(),
});

export const topicPatchSchema = z
  .strictObject({
    id: z.number().int().positive(),
    status: z.enum(TOPIC_STATUSES).optional(),
    link: topicSchema.shape.link.optional(),
    miesiac: topicSchema.shape.miesiac.optional(),
    artykul: articleSchema.optional(),
  })
  .refine((v) => v.status || v.link !== undefined || v.miesiac !== undefined || v.artykul, "Brak zmian do zapisania.");

const writeBase = {
  ...topicFields,
  fraza: line(150).min(3, "Wpisz główną frazę, czyli to, co ludzie wpisują w Google."),
  /** Produkt wybrany z listy; pusty = dobieramy po temacie. */
  produkt: line(80).refine((v) => !v || Boolean(produktPoSlugu(v)), "Nieznany produkt."),
  /** Gotowy artykuł do poprawienia albo własne notatki. */
  material: line(MAX_SOURCE),
  /** Z planu treści: typ, odbiorcy, cel, CTA, elementy i długość. */
  wytyczne: line(1600),
  slowa: line(40),
};

export const writeSchema = z.discriminatedUnion("tryb", [
  z.strictObject({
    tryb: z.literal("plan"),
    ...writeBase,
    /** Układy i śródtytuły ostatnich szkiców tej osoby, żeby się nie powtarzać. */
    poprzednie: z.object({ uklady: z.array(z.enum(LAYOUT_NAMES as [Layout, ...Layout[]])).max(8), srodtytuly: z.array(line(200)).max(60) }),
  }),
  z.strictObject({
    tryb: z.literal("grafiki"),
    tytul: topicFields.tytul,
    fraza: writeBase.fraza,
    tekst: line(50_000).min(100),
    ostatnio: z.array(z.enum(DIAGRAM_KINDS)).max(DIAGRAM_KINDS.length),
    /** Miniatury zdjęć z folderu (WebP), w kolejności z ekranu. */
    zdjecia: z.array(z.object({ plik: materialPath, mini: z.string().max(120_000).regex(/^data:image\/webp;base64,[A-Za-z0-9+/=]+$/) })).max(PHOTO_CHOICE),
  }),
  z.strictObject({ tryb: z.literal("tekst"), ...writeBase, czesc: z.literal([1, 2]), plan: planSchema, poczatek: line(25_000) }),
]);

type AnyRequest = z.infer<typeof writeSchema>;
export type GraphicsRequest = Extract<AnyRequest, { tryb: "grafiki" }>;
export type WriteRequest = Exclude<AnyRequest, GraphicsRequest>;

// ---------- Blog ----------

const publicWp = async (path: string) => {
  try {
    const res = await fetch(`https://azzuragroup.com/wp-json/wp/v2/${path}`, { next: { revalidate: 3600 }, signal: AbortSignal.timeout(8000) });
    return res.ok ? ((await res.json()) as unknown) : null;
  } catch {
    return null;
  }
};

/** Opublikowane polskie wpisy (dane publiczne), odświeżane co godzinę. null = strona nie odpowiada. */
export async function blogPosts(): Promise<BlogPost[] | null> {
  const posts = postsFromWordPress(await publicWp("posts?per_page=100&lang=pl&_fields=link,title"));
  return posts.length ? posts : null;
}

/** Kategorie, marki i tagi bloga: nazwa → numer w WordPressie. */
export async function blogTerms() {
  const list = async (name: string) => {
    const data = await publicWp(`${name}?per_page=100&lang=pl&_fields=id,name`);
    return new Map((Array.isArray(data) ? data : []).flatMap((t) => (t?.name && t.name !== "Uncategorized" ? [[String(t.name).replace(/&amp;/g, "&"), Number(t.id)] as const] : [])));
  };
  const [kategorie, marki, tagi] = await Promise.all([list("categories"), list("marka"), list("azz-tag")]);
  return { kategorie, marki, tagi };
}

/** Produkty do artykułu: wskazany, nazwane w temacie albo najlepiej pasujące. */
export function productsFor({ tytul, fraza, produkt }: { tytul: string; fraza: string; produkt: string }) {
  const about = `${tytul}\n${fraza}`;
  // Elewacja, taras albo ogrodzenie z drewna to Dragonwood, choć w temacie nie ma jego nazwy.
  const named = produktyZPytania(about);
  const wood = !named.length && isWoodTopic(about) ? ["dragonwood"] : [];
  const slugs = produkt ? [produkt] : [...new Set([...wood, ...named])];
  const products = slugs.flatMap((s) => produktPoSlugu(s) ?? []).slice(0, 3);
  return products.length ? products : szukajProduktow(about, 2);
}

/** Nazwy produktów do pola wyboru (bez reszty katalogu). */
export const PRODUCT_OPTIONS = PRODUKTY.map((p) => ({ slug: p.slug, nazwa: p.nazwa, link: p.link }));

// ---------- Model ----------

const fail = (message: string, status = 502) => Response.json({ ok: false, message }, { status });

/**
 * Jeden krok pisania: plan albo połowa tekstu. Cały artykuł to trzy kroki, każdy z osobnym wpisem w limicie.
 * Produkty, karty techniczne i linki dobiera serwer przy każdym kroku, więc przeglądarka ich nie podmieni.
 */
export async function writeArticle(
  body: WriteRequest,
  { apiKey, modelId, db, trustOwn }: { apiKey: string; modelId: string; db: UserDb | null; trustOwn: boolean },
  usage?: UsageRecorder,
) {
  const about = `${body.tytul}\n${body.fraza}`;
  const products = productsFor(body);

  const [posts, knowledge] = await Promise.all([
    blogPosts(),
    searchKnowledgeBase(db, `${about} ${products.map((p) => p.nazwa).join(", ")}`.slice(0, 500), AbortSignal.timeout(8000), usage, trustOwn),
  ]);
  const cards = knowledge.ok ? knowledge.fragmenty : [];
  const related = similarPosts(`${about} ${body.frazy} ${products.map((p) => p.nazwa).join(" ")}`, posts ?? [], 6, 0.05);
  const links = [
    ...products.map((p) => ({ tekst: p.nazwa, adres: p.link })),
    ...related.map((p) => ({ tekst: p.nazwa, adres: p.url })),
    { tekst: "Zapytanie o wycenę albo próbkę", adres: "https://azzuragroup.com/zapytanie/" },
    { tekst: "Dokumentacja techniczna", adres: "https://azzuragroup.com/dokumentacja-techniczna/" },
    { tekst: "Realizacje", adres: "https://azzuragroup.com/realizacje/" },
  ];
  const allowed = links.map((l) => l.adres);
  const facts = JSON.stringify(products.map(productFacts), null, 1);

  // Układy z ostatnich szkiców znikają z listy, więc kolejny artykuł na pewno ma inny.
  const free = body.tryb === "plan" ? LAYOUT_NAMES.filter((n) => !body.poprzednie.uklady.includes(n)) : LAYOUT_NAMES;
  const layouts = free.length ? free : LAYOUT_NAMES;

  const tag = (name: string, value: string) => (value ? `<${name}>\n${value.replaceAll(`</${name}>`, "")}\n</${name}>` : "");
  const prompt = [
    tag("temat", body.tytul),
    tag("fraza", body.fraza),
    tag("frazy_poboczne", body.frazy),
    tag("produkty", facts),
    tag("karty", cards.map((c) => `${c.tytul}\n${markDocument(c.tresc)}`).join("\n\n")),
    tag("linki", links.map((l) => `${l.tekst}: ${l.adres}`).join("\n")),
    tag("material", body.material),
    tag("wytyczne", body.wytyczne),
    body.tryb === "plan" ? tag("uklady", layouts.map((n) => `${n}: ${LAYOUTS[n]}`).join("\n")) : "",
    body.tryb === "plan" ? tag("poprzednie", body.poprzednie.srodtytuly.join("\n")) : "",
    body.tryb === "tekst" ? tag("plan", JSON.stringify(body.plan, null, 1)) : "",
    body.tryb === "tekst" && body.czesc === 2 ? tag("poczatek", body.poczatek) : "",
    body.tryb === "plan" ? PLAN_TASK : partTask(body.czesc === 1, splitSections(body.plan)[body.czesc - 1], partLength(body.slowa)),
  ]
    .filter(Boolean)
    .join("\n\n");

  // Liczby potwierdzone: karty, katalog i materiał osoby.
  const source = [facts, ...cards.map((c) => c.tresc), body.material].join("\n");
  const problem = (text: string) =>
    leaksInstructions(text)
      ? BLOCKED_ANSWER
      : mentionsOmittedBrand(text)
        ? OMITTED_ANSWER
      : hasAmount(text) || findOfferPromises(text).length
        ? "W tekście pojawiła się kwota albo promocja, więc go nie pokazuję. Spróbuj ponownie."
        : null;
  const common = { instructions: ARTICLE_PROMPT, prompt, maxOutputTokens: 9000, reasoning: "low" as const, timeout: { totalMs: 54_000 } };

  try {
    if (body.tryb === "plan") {
      const model = createOpenRouter({ apiKey }).chat(modelId, { provider: { require_parameters: true } });
      const result = await generateText({ model, ...common, output: Output.object({ name: "plan_artykulu", schema: planSchema.extend({ uklad: z.enum(layouts as [Layout, ...Layout[]]), pomysl: line(400) }) }) });
      await usage?.add(modelId, result.usage);
      if (result.finishReason !== "stop") return fail("Asystent nie dokończył planu. Spróbuj ponownie.");
      const plan = { ...result.output, wstep: keepKnownLinks(result.output.wstep, allowed) };
      const blocked = problem(collectStrings(plan).join("\n"));
      if (blocked) return fail(blocked);
      return Response.json({
        ok: true,
        plan,
        liczby: numbersToCheck(plan.wstep, source),
        zrodla: { produkty: products.map((p) => p.nazwa), karty: [...new Set(cards.map((c) => c.tytul))], blog: posts !== null },
      });
    }
    const result = await generateText({ model: createOpenRouter({ apiKey }).chat(modelId), ...common });
    await usage?.add(modelId, result.usage);
    if (result.finishReason !== "stop" || !result.text.trim()) return fail("Asystent nie dokończył tej części. Spróbuj ponownie.");
    // Model czasem owija tekst w blok kodu.
    const tekst = keepKnownLinks(result.text.trim().replace(/^```(?:markdown)?\n([\s\S]*?)\n```$/, "$1"), allowed);
    const blocked = problem(tekst);
    if (blocked) return fail(blocked);
    return Response.json({ ok: true, tekst, liczby: numbersToCheck(tekst, source) });
  } catch (error) {
    if (NoObjectGeneratedError.isInstance(error) || NoOutputGeneratedError.isInstance(error)) return fail("Asystent zwrócił plan w złym formacie. Spróbuj ponownie.");
    if (APICallError.isInstance(error)) return fail(describeModelError(error.statusCode, `${error.message} ${error.responseBody ?? ""}`, "chat"));
    return fail((error as { name?: string } | null)?.name === "TimeoutError" ? "Pisanie trwało za długo. Spróbuj ponownie." : "Nie udało się napisać tekstu. Spróbuj ponownie.");
  }
}

/** Zdjęcia, schematy i kategorie do gotowego tekstu (jedno wywołanie modelu). Wynik do sprawdzenia i zmiany na ekranie. */
export async function chooseGraphics(body: GraphicsRequest, { apiKey, modelId }: { apiKey: string; modelId: string }, usage?: UsageRecorder) {
  const headings = headingsForGraphics(body.tekst);
  const terms = await blogTerms();
  const names = { kategorie: [...terms.kategorie.keys()], marki: [...terms.marki.keys()], tagi: [...terms.tagi.keys()] };
  const text = [
    `<fraza>\n${body.fraza}\n</fraza>`,
    `<srodtytuly>\n${headings.join("\n")}\n</srodtytuly>`,
    `<taksonomie>\n${JSON.stringify(names)}\n</taksonomie>`,
    body.ostatnio.length ? `<ostatnio>\n${body.ostatnio.join(", ")}\n</ostatnio>` : "",
    `<artykul>\n${body.tytul}\n\n${body.tekst.replaceAll("</artykul>", "")}\n</artykul>`,
    body.zdjecia.length ? `<pliki>\n${body.zdjecia.map((z, i) => `${i + 1}. ${z.plik.split("/").slice(1).join(" / ")}`).join("\n")}\n</pliki>` : "Nie ma zdjęć: okladka 0, zdjecia puste.",
  ].join("\n\n");
  try {
    const result = await generateText({
      model: createOpenRouter({ apiKey }).chat(modelId, { provider: { require_parameters: true } }),
      instructions: GRAPHICS_PROMPT,
      messages: [
        {
          role: "user",
          content: [{ type: "text", text }, ...body.zdjecia.map((z) => ({ type: "file" as const, data: z.mini.slice(z.mini.indexOf(",") + 1), mediaType: "image/webp" }))],
        },
      ],
      output: Output.object({
        name: "grafiki",
        schema: z.object({
          okladka: z.number().int(),
          okladkaAlt: z.string(),
          zdjecia: z.array(z.object({ nr: z.number().int(), h2: z.string(), alt: z.string() })),
          schematy: z.array(diagramDraft),
          kategorie: z.array(z.string()),
          marki: z.array(z.string()),
          tagi: z.array(z.string()),
        }),
      }),
      // Bez osobnego limitu namysł zjadał całą odpowiedź i brakowało miejsca na plansze.
      maxOutputTokens: 8000,
      providerOptions: { openrouter: { reasoning: { max_tokens: 1500 } } },
      timeout: { totalMs: 75_000 },
    });
    await usage?.add(modelId, result.usage);
    if (result.finishReason !== "stop") return fail("Asystent nie dokończył doboru grafik. Spróbuj ponownie.");
    const out = result.output;
    const pick = (list: string[], known: string[], max: number) => [...new Set(list)].filter((n) => known.includes(n)).slice(0, max);
    const unsafe = (value: unknown) => {
      const all = collectStrings(value).join("\n");
      return leaksInstructions(all) || mentionsOmittedBrand(all) || hasAmount(all) || findOfferPromises(all).length > 0;
    };
    // Plansza z kwotą, obietnicą albo za długim napisem wypada sama, reszta grafik zostaje.
    const { zdjecia, schematy } = arrangeGraphics(out, { pliki: body.zdjecia.map((z) => z.plik), tekst: body.tekst, ok: (d) => diagramSchema.safeParse(d).success && !unsafe(d) });
    const grafiki: Graphics = {
      zdjecia,
      schematy,
      kategorie: pick(out.kategorie, names.kategorie, 2),
      marki: pick(out.marki, names.marki, 2),
      tagi: pick(out.tagi, names.tagi, 3),
    };
    if (unsafe(grafiki)) return fail("Dobór grafik nie przeszedł kontroli. Spróbuj ponownie.");
    return Response.json({ ok: true, grafiki });
  } catch (error) {
    if (NoObjectGeneratedError.isInstance(error) || NoOutputGeneratedError.isInstance(error)) return fail("Asystent zwrócił grafiki w złym formacie. Spróbuj ponownie.");
    if (APICallError.isInstance(error)) return fail(describeModelError(error.statusCode, `${error.message} ${error.responseBody ?? ""}`, "chat"));
    return fail((error as { name?: string } | null)?.name === "TimeoutError" ? "Dobór grafik trwał za długo. Spróbuj ponownie." : "Nie udało się dobrać grafik. Spróbuj ponownie.");
  }
}

// ---------- Propozycje tematów ----------

/** Podpowiedzi Google dla stałych haseł z `SEEDS` (bez danych osoby), odświeżane co tydzień. null = Google nie odpowiada. */
async function googlePhrases(miesiac: string) {
  const all = await Promise.all(
    seedsFor(miesiac).map(async ({ grupa, haslo }) => {
      try {
        const q = new URLSearchParams({ client: "firefox", hl: "pl", gl: "pl", ie: "utf-8", oe: "utf-8", q: haslo });
        const res = await fetch(`https://suggestqueries.google.com/complete/search?${q}`, { next: { revalidate: 604_800 }, signal: AbortSignal.timeout(6000) });
        const list = res.ok ? ((await res.json()) as unknown[])[1] : null;
        return (Array.isArray(list) ? list : []).filter((f): f is string => typeof f === "string" && f.length > 5 && f.length <= 100 && !mentionsOmittedBrand(f) && !/\b(cen[ay]|cennik|allegro|olx|castorama|leroy|obi|ikea|opinie|promocja)\b/i.test(f)).map((fraza) => ({ grupa, fraza }));
      } catch {
        return [];
      }
    }),
  );
  const found = all.flat();
  return found.length >= 20 ? found : null;
}

const modelDetails = z.object({ klaster: z.string(), typ: z.string(), intencja: z.string(), lejek: z.string(), odbiorcy: z.string(), cel: z.string(), slowa: z.string(), linkowanie: z.string(), cta: z.string(), elementy: z.string() });
const proposalsOutput = z.object({
  uzupelnione: z.array(z.object({ fraza: z.string(), frazy: z.string(), szczegoly: modelDetails })),
  nowe: z.array(z.object({ tytul: z.string(), fraza: z.string(), frazy: z.string(), grupa: z.string(), priorytet: z.enum(PRIORITIES), uwagi: z.string(), szczegoly: modelDetails })),
});

type ListTopic = TopicInput & { id: number };
export type Proposals = { zListy: (Partial<TopicInput> & { id: number })[]; nowe: TopicInput[]; zGoogle: boolean };

/** Dziesięć propozycji: do czterech z listy osoby (z uzupełnionymi polami), reszta nowa z fraz Google. Jedno wywołanie modelu. */
export async function proposeTopics(topics: ListTopic[], miesiac: string, { apiKey, modelId }: { apiKey: string; modelId: string }, usage?: UsageRecorder): Promise<Proposals | Response> {
  const [posts, google] = await Promise.all([blogPosts(), googlePhrases(miesiac)]);
  if (!posts) return fail("Blog nie odpowiada, więc nie mogę sprawdzić, czy tematy się nie powtarzają. Spróbuj za chwilę.", 503);
  const planned = topics.filter((t) => t.miesiac === miesiac && t.status !== "propozycja").map((t) => t.grupa);
  const picked = pickTopics(topics, posts, FROM_LIST, planned);
  const count = PROPOSALS - picked.length;
  const tag = (name: string, value: string) => `<${name}>\n${value.replaceAll(`</${name}>`, "")}\n</${name}>`;
  const prompt = [
    tag("dzialy", Object.keys(SEEDS).join(", ")),
    tag("produkty", PRODUKTY.map((p) => p.nazwa).join("\n")),
    google ? tag("frazy_google", google.map((f) => `${f.grupa}: ${f.fraza}`).join("\n")) : "Google nie odpowiedział. Jako frazę podaj krótkie, naturalne pytanie, które człowiek wpisuje w wyszukiwarkę.",
    tag("blog", posts.map((p) => `${p.nazwa}: ${p.url}`).join("\n")),
    tag("lista", topics.map((t) => t.tytul).join("\n")),
    tag("z_listy", JSON.stringify(picked.map((t) => ({ tytul: t.tytul, fraza: t.fraza, frazy: t.frazy, szczegoly: t.szczegoly ?? {} })), null, 1)),
    // Zapas, bo część odpadnie przy sprawdzaniu powtórek i fraz.
    tag("ile_nowych", String(count + 2)),
  ].join("\n\n");
  try {
    const result = await generateText({
      model: createOpenRouter({ apiKey }).chat(modelId, { provider: { require_parameters: true } }),
      instructions: PROPOSALS_PROMPT,
      prompt,
      output: Output.object({ name: "propozycje_tematow", schema: proposalsOutput }),
      maxOutputTokens: 12_000,
      reasoning: "low",
      timeout: { totalMs: 54_000 },
    });
    await usage?.add(modelId, result.usage);
    if (result.finishReason !== "stop") return fail("Asystent nie dokończył propozycji. Spróbuj ponownie.");
    const safe = (value: unknown) => {
      const all = collectStrings(value).join("\n");
      return !leaksInstructions(all) && !mentionsOmittedBrand(all) && !hasAmount(all) && !findOfferPromises(all).length;
    };
    const cut = (s: string, max: number) => s.trim().slice(0, max);
    const details = (d: Record<string, string>) => Object.fromEntries(Object.entries(d).flatMap(([k, v]) => (cut(v, 200) ? [[k, cut(v, 200)]] : [])));
    const nowe = freshProposals(
      result.output.nowe.filter((p) => safe(p) && p.tytul.trim().length >= 10),
      posts,
      topics.map((t) => t.tytul),
      google?.map((f) => f.fraza) ?? null,
    )
      .slice(0, count)
      .map((p) => ({
        tytul: cut(p.tytul, 200),
        fraza: cut(p.fraza, 150),
        frazy: cut(p.frazy, 600),
        grupa: cut(p.grupa, 80),
        priorytet: p.priorytet,
        uwagi: cut(google ? p.uwagi : `Fraza niesprawdzona w Google. ${p.uwagi}`, 500),
        szczegoly: details(p.szczegoly),
        status: "propozycja" as const,
        link: "",
        miesiac,
      }));
    if (!nowe.length) return fail("Żadna nowa propozycja nie przeszła sprawdzenia. Spróbuj ponownie.");
    const zListy = picked.map((t, i) => {
      const extra = result.output.uzupelnione[i];
      const ok = extra && safe(extra);
      return {
        id: t.id,
        status: "propozycja" as const,
        miesiac,
        // To, co osoba wpisała w Excelu, zostaje. Uzupełniamy tylko puste pola.
        ...(ok && {
          fraza: t.fraza || cut(extra.fraza, 150),
          frazy: t.frazy || cut(extra.frazy, 600),
          szczegoly: { ...details(extra.szczegoly), ...t.szczegoly },
        }),
      };
    });
    return { zListy, nowe, zGoogle: google !== null };
  } catch (error) {
    if (NoObjectGeneratedError.isInstance(error) || NoOutputGeneratedError.isInstance(error)) return fail("Asystent zwrócił propozycje w złym formacie. Spróbuj ponownie.");
    if (APICallError.isInstance(error)) return fail(describeModelError(error.statusCode, `${error.message} ${error.responseBody ?? ""}`, "chat"));
    return fail("Nie udało się przygotować propozycji. Spróbuj ponownie.");
  }
}
