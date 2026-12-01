// Ręczne wywołanie porannego briefingu:
//   npm run briefing:test  – lokalnie, http://localhost:3000
//   npm run briefing:prod  – aplikacja na Vercel, adres ze zmiennej APP_URL w .env.local
// Sekret CRON_SECRET z .env.local trafia tylko do nagłówka Authorization – skrypt nigdy go nie wypisuje.
// Bez dodatkowych bibliotek: .env.local wczytuje wbudowane process.loadEnvFile (Node 20.12+).

const PATH = "/api/cron/morning";
const LOCAL_URL = "http://localhost:3000";
const TIMEOUT_MS = 90_000;
const prod = process.argv.includes("--prod");

try {
  process.loadEnvFile(".env.local");
} catch {
  console.error("Nie znaleziono pliku .env.local. Uruchom skrypt z głównego folderu projektu.");
  process.exit(1);
}

const secret = process.env.CRON_SECRET?.trim();
if (!secret) {
  console.error("W .env.local brakuje zmiennej CRON_SECRET.");
  process.exit(1);
}

/** Adres aplikacji: lokalny albo z APP_URL (sam adres strony, bez ścieżki, np. https://moja-aplikacja.vercel.app). */
function baseUrl() {
  if (!prod) return LOCAL_URL;
  const raw = process.env.APP_URL?.trim();
  if (!raw) {
    console.error("W .env.local brakuje zmiennej APP_URL (adres aplikacji na Vercel, np. https://moja-aplikacja.vercel.app).");
    process.exit(1);
  }
  let url;
  try {
    url = new URL(raw);
  } catch {
    console.error(`APP_URL nie jest poprawnym adresem: „${raw}”. Wpisz np. https://moja-aplikacja.vercel.app`);
    process.exit(1);
  }
  // Sekret leci w nagłówku – tylko szyfrowanym połączeniem.
  if (url.protocol !== "https:") {
    console.error("APP_URL musi zaczynać się od https://");
    process.exit(1);
  }
  return url.origin;
}

const target = `${baseUrl()}${PATH}`;
console.log(`Wywołuję ${target} … (to może potrwać do minuty)`);

let res;
try {
  res = await fetch(target, {
    headers: { Authorization: `Bearer ${secret}` },
    signal: AbortSignal.timeout(TIMEOUT_MS),
    redirect: "manual",
  });
} catch (error) {
  if (error?.name === "TimeoutError") {
    console.error(`Serwer nie odpowiedział w ciągu ${TIMEOUT_MS / 1000} sekund.`);
  } else if (prod) {
    console.error("Aplikacja na Vercel nie odpowiada. Sprawdź adres w APP_URL i połączenie z internetem.");
  } else {
    console.error("Serwer nie odpowiada. Sprawdź, czy działa: npm run dev (http://localhost:3000).");
  }
  process.exit(1);
}

console.log(`Status odpowiedzi: ${res.status}`);

if (res.status >= 300 && res.status < 400) {
  console.error(`Serwer przekierował zapytanie (${res.headers.get("location") ?? "nieznany adres"}). Sprawdź APP_URL – wpisz adres, pod którym aplikacja działa bez przekierowań.`);
  process.exit(1);
}

let body;
try {
  body = await res.json();
} catch {
  console.error(
    prod
      ? "Odpowiedź nie jest w formacie JSON. Możliwe, że wdrożenie ma włączoną ochronę (Vercel Authentication) albo endpoint nie jest jeszcze opublikowany."
      : "Odpowiedź nie jest w formacie JSON – sprawdź logi serwera.",
  );
  process.exit(1);
}

if (body?.ok && body.briefing) {
  console.log(`Zapisano briefing nr ${body.briefing.id} (${body.briefing.created_at}, wyzwalacz: ${body.briefing.trigger_type}).\n`);
  console.log(body.briefing.content);
} else {
  console.error(`Błąd: ${body?.message ?? "nieznany"}`);
  process.exit(1);
}
