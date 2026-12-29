import {
  APICallError,
  NoObjectGeneratedError,
  NoOutputGeneratedError,
  Output,
  convertToModelMessages,
  createUIMessageStreamResponse,
  generateText,
  isStepCount,
  streamText,
  toUIMessageStream,
  type UIMessage,
} from "ai";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { mentionsOmittedBrand, OMITTED_ANSWER } from "./omittedBrands";
import { ANALYSIS_INSTRUCTIONS, INSTRUCTIONS, PLANNER_INSTRUCTIONS, REEL_INSTRUCTIONS, TITLE_INSTRUCTIONS, TRAVEL_SUMMARY_INSTRUCTIONS } from "./prompt";
import { z } from "zod";
import { getHolidays } from "./holidays";
import { findProduct, productFacts } from "./planner";
import { containsPrice, planMonth, weekdayPl } from "./plannerCore";
import {
  analysisSchema,
  classifyModelFailure,
  classifyProviderError,
  enforceReviewRules,
  validateAnalysis,
  type ValidationResult,
} from "./analysis";
import { buildAnalysisPrompt, enforceReviewOnCommands } from "./input";
import { describeModelError } from "./images";
import { createImageTool, IMAGE_MODEL } from "./imageGen";
import { czas } from "./tools";
import { pogoda } from "./weather";
import { waluty } from "./currency";
import { swieta } from "./holidays";
import { wikipedia } from "./wikipedia";
import { kalkulator } from "./calculator";
import { createNotesTool } from "./notes";
import { sprawdzFirme } from "./company";
import { createDiagnosticsTool } from "./diagnostics";
import { createCatalogTool } from "./catalog";
import { produktyZPytania, szukajProduktow } from "./catalogData";
import { rewriteOutputSchema, type RewriteRequest } from "./contentPlanCore";
import { createInstagramTool } from "./instagramTool";
import { MAX_STEPS, hitStepLimit, isLastStep } from "./steps";
import { webSearchTool } from "./model";
import { completeSentences, endsWithSentence } from "./travelHelpers";
import { cleanTitle, messageToText } from "./chatPersistence";
import { createZapiszProfilTool, loadProfile } from "./profile";
import { isAdminEmail } from "./admin";
import { createSearchKnowledgeTool, offerKnowledge } from "./knowledge";
import { WELCOME_MESSAGE_ID, greetingName, hasWelcome, needsOnboarding, onboardingInstruction, profileForPrompt, welcomeText } from "./profileCore";
import type { UserDb } from "./supabase/server";
import { chatHistoryForModel } from "./blockedPhrases";
import { BLOCKED_ANSWER, collectStrings, leaksInstructions, holdAndCheck } from "./outputGuard";
import { findOfferPromises } from "./outputGuardCore";
import { checkRateLimit, type UsageRecorder, type UsageUser } from "./rateLimit";
import { logSecurityEvent } from "./securityEvents";
import { conversationExists, createConversation, deleteIfEmpty, saveExchange, updateConversationTitle } from "./chatStore";
import {
  SLOW_TOOLS,
  TASK_TIMEOUT_MS,
  TOOL_TIMEOUT_MS,
  createToolGuard,
  guardTools,
  summaryInstruction,
  type StopReason,
} from "./guard";

type Config = { apiKey: string; modelId: string };

/**
 * Tryb "chat": rozmowa ze streamingiem i narzędziami.
 * db – klient zalogowanej osoby (getUserDb, utworzony w trasie po sprawdzeniu sesji):
 * rozmowy, wiadomości i profil czytamy i zapisujemy z jej sesją, więc pilnuje RLS.
 */
export async function runChat(
  db: UserDb | null,
  messages: UIMessage[],
  { apiKey, modelId }: Config,
  abortSignal?: AbortSignal,
  requestedConversationId: number | null = null,
  /** Zalogowana osoba (z sesji): e-mail do powitania w historii, id do limitu wywołań (obrazy z narzędzi). */
  user: UsageUser | null = null,
  /** Rejestr użycia tego zapytania (wiersz w api_usage z checkRateLimit). */
  usage: UsageRecorder | null = null,
) {
  const userEmail = user?.email ?? null;
  // Zapis rozmowy: pierwsza wiadomość tworzy rozmowę w bazie, kolejne dopisują się
  // do istniejącej – tylko własnej. Cudzej (albo usuniętej) RLS „nie widzi”: odpowiadamy 404,
  // zanim wywołamy model, i niczego nie zapisujemy.
  // Bez konfiguracji Supabase czat działa dalej, tylko bez zapisu.
  const lastUser = messages[messages.length - 1];
  const userText = lastUser?.role === "user" ? messageToText(lastUser) : "";
  let conversationId: number | null = null;
  let createdNow = false;
  if (db && requestedConversationId && !(await conversationExists(db, requestedConversationId))) {
    return new Response("Nie znaleziono rozmowy. Zacznij nową rozmowę.", { status: 404 });
  }
  if (db && userText) {
    if (requestedConversationId) {
      conversationId = requestedConversationId;
    } else {
      conversationId = await createConversation(db, userText);
      createdNow = conversationId !== null;
    }
  }

  const openrouter = createOpenRouter({ apiKey });
  // Obraz z narzędzia agenta to osobne płatne wywołanie – liczy się do tego samego limitu.
  const imageLimit = async () => {
    if (!user) return { ok: false as const, message: "Brak zalogowanej osoby – nie można wygenerować obrazu." };
    const decision = await checkRateLimit(user, "/api/agent (narzędzie: obraz)", IMAGE_MODEL);
    return decision.ok ? { ok: true as const, usage: decision.usage } : { ok: false as const, message: decision.message };
  };
  // Zdarzenia bezpieczeństwa: sam powód, bez treści rozmowy.
  const blocked = (reason: string) => (user ? logSecurityEvent(user, "zatrzymana odpowiedź", reason) : undefined);
  const notesForbidden = (text: string) => {
    const leak = leaksInstructions(text) || mentionsOmittedBrand(text);
    if (leak) void blocked("notatka: znacznik albo fragment instrukcji agenta");
    return leak;
  };
  // Statystyka w panelu administratora: czy asystent w tej odpowiedzi sprawdził katalog.
  // Liczymy produkty wskazane z nazwy albo marki w pytaniu osoby (nie w zapytaniu modelu do katalogu).
  // Stan żyje tylko w tym zapytaniu; do api_usage trafiają same identyfikatory, bez treści pytania.
  let catalogChecked = false;
  const baseTools = {
    // Wyszukiwanie wykonuje OpenRouter po swojej stronie (server tool) – definicja w lib/model.ts.
    web_search: webSearchTool(apiKey),
    pogoda,
    waluty,
    swieta,
    wikipedia,
    kalkulator,
    czas,
    notatki: createNotesTool(db, notesForbidden),
    sprawdzFirme,
    zapiszProfil: createZapiszProfilTool(db, () => void blocked("profil: znacznik albo fragment instrukcji agenta")),
    searchKnowledge: createSearchKnowledgeTool(db, usage ?? undefined, isAdminEmail(userEmail)),
    katalogProduktow: createCatalogTool(() => {
      catalogChecked = true;
    }),
    postInstagram: createInstagramTool(apiKey, imageLimit),
    generujObraz: createImageTool(apiKey, imageLimit),
  };
  // Strażnik: najwyżej 16 wywołań narzędzi, 10 s na źródło, bez powtarzania
  // nieudanych wywołań. Liczy osobno od kroków modelu.
  const guard = createToolGuard();
  const tools = guardTools(
    {
      ...baseTools,
      diagnostyka: createDiagnosticsTool({
        modelId,
        toolNames: [...Object.keys(baseTools), "diagnostyka"],
        maxSteps: MAX_STEPS,
      }),
    },
    guard,
  );

  // Pamięć o użytkowniku: profil z bazy dołączany do instrukcji przed każdą odpowiedzią
  // (jako dane w znaczniku <profil>, nie polecenia).
  const profile = await loadProfile(db);
  // Pierwsze wejście: tylko przy pustym profilu i gdy rozmowa zaczyna się od powitania z pytaniami.
  // Po zapisaniu odpowiedzi profil nie jest pusty – instrukcja znika i agent już nie pyta.
  const onboarding = db && needsOnboarding(profile) && hasWelcome(messages) ? onboardingInstruction() : "";
  // Powitanie do zapisu w historii składa serwer – tak samo jak na stronie czatu (nie bierzemy tekstu od przeglądarki).
  const welcomeToSave =
    messages[0]?.id === WELCOME_MESSAGE_ID ? welcomeText(greetingName(profile?.name, userEmail), Boolean(profile?.name)) : "";
  const chatInstructions = [INSTRUCTIONS, profileForPrompt(profile), onboarding].filter(Boolean).join("\n\n");

  // Ustawiane w prepareStep, gdy agent musi kończyć: limit kroków, narzędzi albo czasu.
  let stopReason: StopReason | null = null;

  const result = streamText({
    model: openrouter.chat(modelId),
    instructions: chatInstructions,
    // tools: wyniki narzędzi z historii też przechodzą przez toModelOutput,
    // więc model nigdy nie dostaje pliku obrazu, tylko krótki tekst.
    // ignoreIncompleteToolCalls: odpowiedź przerwana przyciskiem Stop może mieć
    // narzędzie bez wyniku – pomijamy je, żeby kolejne pytanie działało.
    // Wcześniejsze wiadomości użytkownika, które nie przechodzą walidacji, nie trafiają do modelu.
    messages: await convertToModelMessages(chatHistoryForModel(messages), { tools, ignoreIncompleteToolCalls: true }),
    abortSignal,
    onAbort: ({ steps }) => {
      console.info("[agent] przerwane przez użytkownika", { kroki: steps.length, narzedzia: guard.calls });
    },
    // Rejestr użycia: tokeny łącznie ze wszystkich kroków odpowiedzi (totalUsage w onEnd, AI SDK 7).
    onEnd: async ({ totalUsage }) => {
      await usage?.add(modelId, totalUsage);
      if (catalogChecked) {
        const named = produktyZPytania(userText);
        // Diagnostyka bez treści: sama liczba produktów.
        console.info("[statystyka] katalog sprawdzony", { produktyZNazwy: named.length });
        if (named.length > 0) await usage?.products(named);
      }
    },
    tools,
    stopWhen: isStepCount(MAX_STEPS),
    // Twarde limity czasu: całe zadanie 60 s; narzędzie – zapas ponad 10 s strażnika
    // (obrazy mają dłuższy limit, bo to generowanie, nie odczyt danych).
    timeout: {
      totalMs: TASK_TIMEOUT_MS,
      toolMs: TOOL_TIMEOUT_MS + 1000,
      tools: {
        generujObrazMs: SLOW_TOOLS.generujObraz + 5000,
        postInstagramMs: SLOW_TOOLS.postInstagram + 5000,
      },
    },
    // Pętla ReAct: narzędzie → wynik → decyzja. Gdy kończą się kroki, wywołania
    // narzędzi albo czas, zabraniamy narzędzi i prosimy o wynik częściowy.
    prepareStep: ({ stepNumber }) => {
      const reason: StopReason | null = isLastStep(stepNumber) ? "kroki" : guard.stopReason();
      if (!reason) return {};
      stopReason ??= reason;
      return {
        toolChoice: "none",
        instructions: `${chatInstructions}\n\n${summaryInstruction(reason, MAX_STEPS)}`,
      };
    },
    // Diagnostyka kroków: tylko nazwy i liczby, bez treści rozmowy.
    onStepEnd: (step) => {
      const types: Record<string, number> = {};
      for (const c of step.content) types[c.type] = (types[c.type] ?? 0) + 1;
      console.info("[agent] krok", {
        koniec: step.finishReason,
        narzedzia: step.toolCalls.map((t) => t.toolName),
        zrodla: step.sources.length,
        czesci: types,
        przypisyWTekscie: /\[\d+\]/.test(step.text),
        metadaneDostawcy: Object.fromEntries(
          Object.entries(step.providerMetadata ?? {}).map(([k, v]) => [k, Object.keys(v ?? {})]),
        ),
      });
    },
  });

  let usedModel: string | undefined;
  let steps = 0;

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({
      // Filtr wyjścia: cała odpowiedź jest zbierana i sprawdzana, zanim trafi do przeglądarki
      // i do historii w bazie (bez pisania na żywo – świadoma decyzja). Obietnicę rabatu
      // albo darmowej dostawy porównujemy z bazą wiedzy tej osoby.
      stream: holdAndCheck(result.stream, { knowledge: () => offerKnowledge(db, isAdminEmail(userEmail)), onBlocked: blocked }),
      sendSources: true,
      // Na końcu: czas pobrania źródeł i model, który faktycznie odpowiedział
      // (pole "model" z odpowiedzi API, przekazane przez SDK w finish-step).
      // originalMessages: w onEnd dostajemy całą rozmowę z gotową odpowiedzią.
      originalMessages: messages,
      // Zapis raz, po zakończeniu odpowiedzi (nie każdy kawałek streamingu osobno).
      onEnd: async ({ messages: all, isAborted }) => {
        if (!conversationId) return;
        const response = all[all.length - 1];
        const answerText = response?.role === "assistant" ? messageToText(response, { aborted: isAborted }) : "";
        if (answerText || isAborted) {
          // Powitanie zapisujemy raz – w nowej rozmowie, która się od niego zaczęła.
          const welcome = createdNow ? welcomeToSave : "";
          const saved = await saveExchange(db, conversationId, userText, answerText, welcome);
          // Tytuł od modelu tylko raz: po pierwszej pełnej odpowiedzi w nowej rozmowie.
          if (saved && createdNow && !isAborted && answerText) {
            await nameConversation(db, conversationId, userText, answerText, { apiKey, modelId }, usage);
          }
        } else if (createdNow) {
          // Błąd modelu przed odpowiedzią: nie zostawiamy pustej rozmowy.
          await deleteIfEmpty(db, conversationId);
        }
      },
      messageMetadata: ({ part }) => {
        // Numer rozmowy od razu na starcie – czat dopisze kolejne wiadomości do niej.
        if (part.type === "start") return { conversationId };
        if (part.type === "finish-step") {
          steps += 1;
          usedModel = part.response.modelId;
        }
        if (part.type === "finish") {
          return {
            fetchedAt: new Date().toISOString(),
            modelId: usedModel,
            stoppedAtLimit: stopReason !== null || hitStepLimit(steps, part.finishReason),
            stopReason: stopReason ?? (hitStepLimit(steps, part.finishReason) ? "kroki" : undefined),
            maxSteps: MAX_STEPS,
            stats: { kroki: steps, wywolaniaNarzedzi: guard.calls, czasMs: guard.elapsedMs() },
          };
        }
        return undefined;
      },
      onError: (error) =>
        (error as { name?: string } | null)?.name === "TimeoutError"
          ? `Zadanie przekroczyło ${TASK_TIMEOUT_MS / 1000} sekund i zostało przerwane. Powyżej to, co agent zdążył ustalić – zadaj pytanie w mniejszych częściach.`
          : APICallError.isInstance(error)
          ? describeModelError(error.statusCode, `${error.message} ${error.responseBody ?? ""}`, "chat")
          : describeModelError(undefined, undefined, "chat"),
    }),
  });
}

function reply(result: ValidationResult) {
  if (result.ok) return Response.json(result);
  const status = result.kind === "config" ? 503 : 502;
  return Response.json(result, { status });
}

/** Tryb "analyze": wynik strukturalny sprawdzany schematem na serwerze. */
export async function runAnalyze(
  message: string,
  { apiKey, modelId }: Config,
  { usage, user }: { usage?: UsageRecorder; user?: UsageUser } = {},
) {
  // require_parameters: OpenRouter wybiera tylko dostawców obsługujących
  // structured output, zamiast po cichu go pominąć.
  const model = createOpenRouter({ apiKey }).chat(modelId, {
    provider: { require_parameters: true },
  });

  try {
    const result = await generateText({
      model,
      instructions: ANALYSIS_INSTRUCTIONS,
      prompt: buildAnalysisPrompt(message),
      output: Output.object({ name: "analiza", schema: analysisSchema }),
      maxOutputTokens: 1000,
    });
    await usage?.add(modelId, result.usage);
    if (result.finishReason !== "stop") {
      return reply(classifyModelFailure(result.finishReason, result.text));
    }
    // Druga, niezależna walidacja: nic nie jest uzupełniane ani poprawiane.
    const validated = validateAnalysis(result.output);
    if (!validated.ok) return reply(validated);
    // Filtr wyjścia: wynik analizy też nie może zdradzać instrukcji agenta.
    if (leaksInstructions(collectStrings(validated.analysis).join("\n"))) {
      console.warn("[filtr wyjścia] analiza zablokowana: znacznik albo fragment instrukcji");
      if (user) await logSecurityEvent(user, "zatrzymana odpowiedź", "analiza: znacznik albo fragment instrukcji agenta");
      return reply({ ok: false, kind: "blocked", message: BLOCKED_ANSWER, issues: [] });
    }
    if (mentionsOmittedBrand(collectStrings(validated.analysis).join("\n"))) return reply({ ok: false, kind: "blocked", message: OMITTED_ANSWER, issues: [] });
    return reply({
      ok: true,
      analysis: enforceReviewOnCommands(enforceReviewRules(validated.analysis), message),
    });
  } catch (error) {
    if (NoObjectGeneratedError.isInstance(error)) {
      return reply(classifyModelFailure(error.finishReason, error.text));
    }
    if (NoOutputGeneratedError.isInstance(error)) {
      return reply(classifyModelFailure(undefined, undefined));
    }
    if (APICallError.isInstance(error)) {
      return reply(classifyProviderError(error.statusCode, error.responseBody));
    }
    return reply(classifyProviderError(undefined, undefined));
  }
}

/** Krótkie podsumowanie podróży (2–3 zdania) na podstawie danych z kart. */
export async function runTravelSummary(prompt: string, { apiKey, modelId }: Config, usage?: UsageRecorder) {
  const model = createOpenRouter({ apiKey }).chat(modelId);

  // Limit tokenów obejmuje też „myślenie” modelu (rozumowanie). Przy 300 tokenach
  // model rozumujący zużywał prawie wszystko na myślenie i tekst się urywał.
  // Dlatego: większy limit, niskie rozumowanie i sprawdzenie, czy tekst jest pełny.
  const attempt = async (maxOutputTokens: number) => {
    const result = await generateText({
      model,
      instructions: TRAVEL_SUMMARY_INSTRUCTIONS,
      prompt,
      maxOutputTokens,
      reasoning: "low",
      timeout: { totalMs: 25_000 },
    });
    await usage?.add(modelId, result.usage);
    const text = result.text.trim();
    const complete = result.finishReason === "stop" && endsWithSentence(text);
    // Diagnostyka: tylko liczby, bez treści.
    console.info("[podsumowanie]", {
      koniec: result.finishReason,
      limit: maxOutputTokens,
      tokenyTekstu: result.usage.outputTokenDetails?.textTokens,
      tokenyRozumowania: result.usage.outputTokenDetails?.reasoningTokens,
      pelne: complete,
    });
    return { text, complete };
  };

  try {
    let { text, complete } = await attempt(1500);
    // Druga próba z większym zapasem, gdy model urwał w pół zdania.
    if (!complete) ({ text, complete } = await attempt(3000));
    const summary = completeSentences(text, 3);
    if (!summary) {
      return Response.json(
        { ok: false, message: "Model nie dokończył podsumowania. Kliknij „Spróbuj ponownie”." },
        { status: 502 },
      );
    }
    return Response.json({ ok: true, podsumowanie: summary, pobrano: new Date().toISOString() });
  } catch (error) {
    const message = APICallError.isInstance(error)
      ? describeModelError(error.statusCode, `${error.message} ${error.responseBody ?? ""}`, "chat")
      : "Nie udało się przygotować podsumowania. Spróbuj ponownie.";
    return Response.json({ ok: false, message }, { status: 502 });
  }
}

// ---------- Planer social media: szkice na jeden tydzień ----------

const weekDraftSchema = z.object({
  posty: z
    .array(
      z.object({
        data: z.string().describe("Data posta RRRR-MM-DD, taka jak w zadaniu."),
        linkedin: z.string().min(80).max(3000).describe("Szkic posta LinkedIn."),
        instagram: z.string().min(80).max(2200).describe("Szkic opisu posta Instagram."),
        tiktok: z.string().min(80).max(2200).describe("Scenariusz filmu TikTok: początek, ujęcia, opis."),
      }),
    )
    .min(1)
    .max(5),
});

export type WeekDraft = { data: string; linkedin: string; instagram: string; tiktok: string; uwagi: string[] };

/** Dopisuje link do produktu, jeśli model go pominął. */
function ensureLink(text: string, link: string) {
  return text.includes(link) ? text.trim() : `${text.trim()}\n\n${link}`;
}

/** Okazje (święta PL) dla dat – liczone na serwerze tak samo jak w planie. */
async function occasionsFor(dates: string[]) {
  const result = new Map<string, string[] | null>();
  for (const month of [...new Set(dates.map((d) => d.slice(0, 7)))]) {
    const holidays = await getHolidays("PL", Number(month.slice(0, 4)));
    const list = "blad" in holidays ? null : holidays.swieta.map((h) => ({ data: h.data, nazwa: h.nazwa }));
    const plan = planMonth(month, list);
    const byDate = new Map(plan.tygodnie.flatMap((w) => w.posty).map((p) => [p.data, p.okazje]));
    for (const d of dates.filter((x) => x.startsWith(month))) {
      result.set(d, byDate.get(d) ?? (list ? list.filter((h) => h.data === d).map((h) => h.nazwa) : null));
    }
  }
  return result;
}

/** Jedno wywołanie modelu na tydzień: szkice LinkedIn, Instagram i TikTok dla 1–5 postów. */
export async function runWeekDrafts(
  posts: { data: string; slug: string }[],
  { apiKey, modelId }: Config,
  usage?: UsageRecorder,
) {
  const products = posts.map((p) => findProduct(p.slug));
  if (products.some((p) => !p)) {
    return Response.json({ ok: false, message: "Nieznany produkt w planie. Odśwież plan." }, { status: 400 });
  }
  const occasions = await occasionsFor(posts.map((p) => p.data));
  const items = posts.map((p, i) => ({
    data: p.data,
    dzienTygodnia: weekdayPl(p.data),
    okazje: occasions.get(p.data) ?? [],
    produkt: productFacts(products[i]!),
  }));
  const prompt =
    `Przygotuj szkice dla ${items.length} postów.\n<dane>\n${JSON.stringify(items, null, 1)}\n</dane>\n` +
    `Gdy „okazje” to pusta lista albo null – brak okazji, nie wymyślaj żadnej.`;

  const model = createOpenRouter({ apiKey }).chat(modelId, { provider: { require_parameters: true } });
  try {
    const result = await generateText({
      model,
      instructions: PLANNER_INSTRUCTIONS,
      prompt,
      output: Output.object({ name: "szkice_tygodnia", schema: weekDraftSchema }),
      // Zapas na rozumowanie modelu, żeby tekst nie był ucinany.
      maxOutputTokens: 10000,
      reasoning: "low",
      timeout: { totalMs: 55_000 },
    });
    await usage?.add(modelId, result.usage);
    console.info("[planer] tydzień", {
      koniec: result.finishReason,
      posty: items.length,
      tokenyTekstu: result.usage.outputTokenDetails?.textTokens,
      tokenyRozumowania: result.usage.outputTokenDetails?.reasoningTokens,
    });
    if (result.finishReason !== "stop") {
      return Response.json(
        { ok: false, message: "Model nie dokończył szkiców. Kliknij „Rozpisz tydzień” jeszcze raz." },
        { status: 502 },
      );
    }
    if (mentionsOmittedBrand(collectStrings(result.output).join("\n"))) return Response.json({ ok: false, message: OMITTED_ANSWER }, { status: 502 });
    const byDate = new Map(result.output.posty.map((p) => [p.data, p]));
    const szkice: WeekDraft[] = [];
    for (const [i, item] of items.entries()) {
      const draft = byDate.get(item.data) ?? result.output.posty[i];
      if (!draft) continue;
      const link = item.produkt.link;
      const linkedin = ensureLink(draft.linkedin, link);
      const instagram = ensureLink(draft.instagram, link);
      const tiktok = draft.tiktok.trim();
      const uwagi: string[] = [];
      if ([linkedin, instagram, tiktok].some(containsPrice)) uwagi.push("Sprawdź: w szkicu pojawia się cena lub kwota.");
      if (!/#\p{L}/u.test(instagram)) uwagi.push("Sprawdź: brak hashtagów w szkicu Instagram.");
      szkice.push({ data: item.data, linkedin, instagram, tiktok, uwagi });
    }
    if (szkice.length === 0) {
      return Response.json({ ok: false, message: "Model nie zwrócił szkiców. Spróbuj ponownie." }, { status: 502 });
    }
    return Response.json({
      ok: true,
      szkice,
      zrodla: ["Katalog produktów Azzura Group (azzuragroup.com)", "Nager.Date (date.nager.at)", "Szkic: model AI (OpenRouter)"],
      przygotowano: new Date().toISOString(),
    });
  } catch (error) {
    if (NoObjectGeneratedError.isInstance(error) || NoOutputGeneratedError.isInstance(error)) {
      return Response.json(
        { ok: false, message: "Model zwrócił szkice w złym formacie. Kliknij „Rozpisz tydzień” jeszcze raz." },
        { status: 502 },
      );
    }
    const message = APICallError.isInstance(error)
      ? describeModelError(error.statusCode, `${error.message} ${error.responseBody ?? ""}`, "chat")
      : (error as { name?: string } | null)?.name === "TimeoutError"
        ? "Model nie zdążył w 55 sekund. Spróbuj ponownie."
        : "Nie udało się przygotować szkiców. Spróbuj ponownie.";
    return Response.json({ ok: false, message }, { status: 502 });
  }
}

/** Nowa treść albo zmiana jednego posta w Planerze. Niczego nie zapisuje: zmiany zatwierdza osoba. */
export async function rewritePost(body: RewriteRequest, { apiKey, modelId }: Config, usage?: UsageRecorder) {
  const wskazane = new Set(produktyZPytania(`${body.tytul}\n${body.tekst}\n${body.polecenie}`));
  // Profil Azzura Group na Instagramie jest bez Dragonwood, bo ta marka ma własny.
  const bezDragonwood = body.kanal === "instagram" && body.konto === "azzuragroup";
  const pasuje = (p: { marka: string }) => !(bezDragonwood && p.marka === "Dragonwood");
  const produkty = [...wskazane].flatMap((slug) => findProduct(slug) ?? []).filter(pasuje).slice(0, 3);
  if (!produkty.length) produkty.push(...szukajProduktow(body.konto === "dragonwood.pl" ? "Dragonwood" : body.tytul).filter(pasuje).slice(0, 1));
  const post = {
    kanal: body.kanal,
    konto: body.konto,
    format: body.format,
    tytul: body.tytul,
    opis: body.tekst,
    miejsceNapisow: body.napisy,
    sceny: body.sceny.map((x, i) => ({ nr: i + 1, rodzaj: x.film ? "film" : "zdjęcie", sekundy: x.sekundy, duzy: x.duzy, maly: x.maly, cale: x.cale })),
  };
  const model = createOpenRouter({ apiKey }).chat(modelId, { provider: { require_parameters: true } });
  try {
    const result = await generateText({
      model,
      instructions: REEL_INSTRUCTIONS,
      prompt:
        `<post>\n${JSON.stringify(post, null, 1)}\n</post>\n<produkty>\n${JSON.stringify(produkty.map(productFacts), null, 1)}\n</produkty>` +
        (body.polecenie ? `\n<prosba>\n${body.polecenie}\n</prosba>` : ""),
      output: Output.object({ name: "post_i_rolka", schema: rewriteOutputSchema }),
      maxOutputTokens: 6000,
      reasoning: "low",
      timeout: { totalMs: 55_000 },
    });
    await usage?.add(modelId, result.usage);
    if (result.finishReason !== "stop") {
      return Response.json({ ok: false, message: "Model nie dokończył treści. Spróbuj ponownie." }, { status: 502 });
    }
    const wynik = result.output;
    const text = collectStrings(wynik).join("\n");
    if (leaksInstructions(text)) return Response.json({ ok: false, message: BLOCKED_ANSWER }, { status: 502 });
    if (mentionsOmittedBrand(text)) return Response.json({ ok: false, message: OMITTED_ANSWER }, { status: 502 });
    // Ceny i obietnice (rabat, darmowa dostawa) nie wchodzą do posta.
    if (containsPrice(text) || findOfferPromises(text).length) {
      return Response.json({ ok: false, message: "W nowej treści pojawiła się cena albo promocja, więc jej nie pokazuję. Spróbuj ponownie." }, { status: 502 });
    }
    return Response.json({ ok: true, wynik });
  } catch (error) {
    const message =
      NoObjectGeneratedError.isInstance(error) || NoOutputGeneratedError.isInstance(error)
        ? "Model zwrócił treść w złym formacie. Spróbuj ponownie."
        : APICallError.isInstance(error)
          ? describeModelError(error.statusCode, `${error.message} ${error.responseBody ?? ""}`, "chat")
          : (error as { name?: string } | null)?.name === "TimeoutError"
            ? "Model nie zdążył w 55 sekund. Spróbuj ponownie."
            : "Nie udało się przygotować treści. Spróbuj ponownie.";
    return Response.json({ ok: false, message }, { status: 502 });
  }
}

/**
 * Tytuł rozmowy od modelu (3–5 słów). Limit tokenów obejmuje też „myślenie” modelu,
 * więc dajemy zapas i ponawiamy raz, gdy tekst wyjdzie pusty.
 * Przy błędzie zostaje tytuł z pierwszej wiadomości.
 */
async function nameConversation(
  db: UserDb | null,
  id: number,
  userText: string,
  answerText: string,
  { apiKey, modelId }: Config,
  usage: UsageRecorder | null = null,
) {
  const model = createOpenRouter({ apiKey }).chat(modelId);
  const prompt = `<rozmowa>\nUżytkownik: ${userText.slice(0, 1500)}\nAsystent: ${answerText.slice(0, 1500)}\n</rozmowa>`;
  for (const maxOutputTokens of [1500, 3000]) {
    try {
      const result = await generateText({
        model,
        instructions: TITLE_INSTRUCTIONS,
        prompt,
        maxOutputTokens,
        reasoning: "low",
        timeout: { totalMs: 20_000 },
      });
      await usage?.add(modelId, result.usage);
      const title = cleanTitle(result.text);
      // Diagnostyka: tylko liczby i tak/nie, bez treści.
      console.info("[tytuł]", {
        rozmowa: id,
        koniec: result.finishReason,
        limit: maxOutputTokens,
        tokenyTekstu: result.usage.outputTokenDetails?.textTokens,
        tokenyRozumowania: result.usage.outputTokenDetails?.reasoningTokens,
        jestTytul: Boolean(title),
      });
      if (title && !mentionsOmittedBrand(title)) {
        const saved = await updateConversationTitle(db, id, title);
        console.info("[tytuł] zapisany w conversations.title:", saved ? "tak" : "nie");
        return;
      }
    } catch (error) {
      console.info("[tytuł] błąd modelu", (error as { name?: string } | null)?.name ?? "nieznany");
      return;
    }
  }
}
