// Zdarzenie testowe dla webhooka: npm run webhook:test
// Wysyła POST na http://localhost:3000/api/webhook z sekretem WEBHOOK_SECRET z .env.local.
// Sekret trafia tylko do nagłówka Authorization – skrypt nigdy go nie wypisuje.
// Bez dodatkowych bibliotek: .env.local wczytuje wbudowane process.loadEnvFile (Node 20.12+).

const URL_ = "http://localhost:3000/api/webhook";
const TIMEOUT_MS = 90_000;

const EVENT = {
  event_id: "evt-101",
  type: "nowe_zapytanie",
  data: {
    klient: "Pracownia Architektoniczna Nowak",
    rola: "architekt",
    produkt: "płyty Fibrex A1 na elewację",
    ilosc: "1200 m2",
    tresc: "Potrzebujemy wyceny i terminu dostawy na budowę w Krakowie. Inwestor chce ruszyć z elewacją w marcu.",
  },
};

try {
  process.loadEnvFile(".env.local");
} catch {
  console.error("Nie znaleziono pliku .env.local. Uruchom skrypt z głównego folderu projektu.");
  process.exit(1);
}

const secret = process.env.WEBHOOK_SECRET?.trim();
if (!secret) {
  console.error("W .env.local brakuje zmiennej WEBHOOK_SECRET.");
  process.exit(1);
}

console.log(`Wysyłam zdarzenie ${EVENT.event_id} (${EVENT.type}) na ${URL_} … (to może potrwać do minuty)`);

let res;
try {
  res = await fetch(URL_, {
    method: "POST",
    headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
    body: JSON.stringify(EVENT),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
} catch (error) {
  console.error(
    error?.name === "TimeoutError"
      ? `Serwer nie odpowiedział w ciągu ${TIMEOUT_MS / 1000} sekund.`
      : "Serwer nie odpowiada. Sprawdź, czy działa: npm run dev (http://localhost:3000).",
  );
  process.exit(1);
}

console.log(`Status odpowiedzi: ${res.status}`);

let body;
try {
  body = await res.json();
} catch {
  console.error("Odpowiedź nie jest w formacie JSON – sprawdź logi serwera.");
  process.exit(1);
}

if (body?.ok && body.briefing) {
  console.log(
    body.duplikat
      ? `To zdarzenie już było – pokazuję notatkę nr ${body.briefing.id} zapisaną wcześniej (bez ponownego wywołania modelu).\n`
      : `Zapisano notatkę nr ${body.briefing.id} (${body.briefing.created_at}, wyzwalacz: ${body.briefing.trigger_type}).\n`,
  );
  console.log(body.briefing.content);
} else {
  console.error(`Błąd: ${body?.message ?? "nieznany"}`);
  process.exit(1);
}
