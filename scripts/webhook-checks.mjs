// Dowody testów webhooka (lokalnie albo na Vercel z --prod):
//   npm run webhook:test:bad-secret  – zły sekret → oczekiwane 401 (bez modelu i bez wpisu)
//   npm run webhook:test:bad-data    – zdarzenie bez pola type → oczekiwane 400 (bez modelu i bez wpisu)
//   npm run webhook:test:twice       – to samo nowe zdarzenie wysłane 2 razy jednocześnie →
//                                      jeden wpis (jedno wywołanie modelu) i jedna odpowiedź „powtórka”
// Na Vercel: dopisz -- --prod, np. npm run webhook:test:twice -- --prod
import { randomBytes } from "node:crypto";
import { fail, isProd, loadEnv, request, secretFrom, verdict, where } from "./lib.mjs";

const PATH = "/api/webhook";
const mode = process.argv[2];

const testEvent = (eventId) => ({
  event_id: eventId,
  type: "nowe_zapytanie",
  data: {
    klient: "Pracownia Architektoniczna Nowak",
    rola: "architekt",
    produkt: "płyty Fibrex A1 na elewację",
    ilosc: "1200 m2",
    tresc: "Potrzebujemy wyceny i terminu dostawy na budowę w Krakowie. Inwestor chce ruszyć z elewacją w marcu.",
  },
});

const post = (secret, body) =>
  request(PATH, {
    method: "POST",
    headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

loadEnv();

if (mode === "bad-secret") {
  console.log(`Test: zły sekret – ${where()}`);
  console.log("Wysyłam poprawne zdarzenie z losowym, złym sekretem w nagłówku Authorization…");
  // Losowy sekret, który na pewno nie jest prawdziwy (prawdziwy nie jest tu nawet wczytywany).
  const { status, body } = await post(`zly-sekret-${randomBytes(8).toString("hex")}`, testEvent("evt-zly-sekret"));
  console.log(`Status odpowiedzi: ${status}`);
  console.log(`Odpowiedź: ${body?.message ?? "(brak komunikatu)"}`);
  verdict(status === 401, "odmowa 401 przed sprawdzeniem danych – bez wywołania modelu i bez wpisu w bazie.");
} else if (mode === "bad-data") {
  console.log(`Test: złe dane (brak pola type) – ${where()}`);
  const secret = secretFrom("WEBHOOK_SECRET");
  const { type: _pominiete, ...withoutType } = testEvent("evt-zle-dane");
  console.log("Wysyłam zdarzenie z poprawnym sekretem, ale bez pola type…");
  const { status, body } = await post(secret, withoutType);
  console.log(`Status odpowiedzi: ${status}`);
  console.log(`Odpowiedź: ${body?.message ?? "(brak komunikatu)"}`);
  verdict(status === 400, "odrzucone zdarzenie 400 z komunikatem – bez wywołania modelu i bez wpisu w bazie.");
} else if (mode === "twice") {
  const secret = secretFrom("WEBHOOK_SECRET");
  const eventId = `evt-test-${Date.now()}`;
  console.log(`Test: to samo zdarzenie dwa razy jednocześnie – ${where()}`);
  console.log(`Nowe event_id: ${eventId}. Wysyłam dwa identyczne zapytania naraz… (to może potrwać do minuty)\n`);
  const event = testEvent(eventId);
  const results = await Promise.all([post(secret, event), post(secret, event)]);

  // Stara wersja endpointu (sprzed ochrony na event_id) nie zwraca pól „powtorka” i „wpis”.
  if (results.some((r) => r.body?.ok && r.body.powtorka === undefined)) {
    console.log(
      "Uwaga: serwer odpowiada w starym formacie (bez pól „powtorka” i „wpis”) – działa na nim wersja sprzed ochrony przed powtórką." +
        (isProd ? " Opublikuj najnowsze zmiany na Vercel i powtórz test.\n" : "\n"),
    );
  }

  results.forEach(({ status, body }, i) => {
    const kind = body?.powtorka ? "powtórka" : body?.ok ? "nowy wpis" : "błąd";
    const id = body?.wpis ?? body?.briefing?.id;
    console.log(`Zapytanie ${i + 1}: status ${status}, ${kind}${id ? `, wpis nr ${id}` : ""}`);
    if (body?.message) console.log(`  ${body.message}`);
  });

  const created = results.filter((r) => r.status === 200 && r.body?.ok && !r.body.powtorka);
  const repeats = results.filter((r) => r.status === 200 && r.body?.ok && r.body.powtorka);
  const sameEntry = created.length === 1 && repeats.length === 1 && created[0].body.wpis === repeats[0].body.wpis;
  if (created[0]?.body?.briefing?.content) {
    console.log(`\nTreść wpisu nr ${created[0].body.wpis ?? created[0].body.briefing.id}:\n${created[0].body.briefing.content}`);
  }
  verdict(
    sameEntry,
    sameEntry
      ? `jeden wpis (nr ${created[0].body.wpis}, jedno wywołanie modelu) i jedna odpowiedź „powtórka” wskazująca ten sam wpis.`
      : "oczekiwano dokładnie jednego nowego wpisu i jednej powtórki z tym samym numerem wpisu.",
  );
} else {
  fail(`Nieznany test „${mode ?? ""}”. Użyj: bad-secret, bad-data albo twice${isProd ? " (z --prod)" : ""}.`);
}
