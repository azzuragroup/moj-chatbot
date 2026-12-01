// Wspólne funkcje skryptów testowych (briefing i webhook). Bez dodatkowych bibliotek.
// Sekrety z .env.local trafiają tylko do nagłówka Authorization – nigdy nie są wypisywane.

export const LOCAL_URL = "http://localhost:3000";
export const TIMEOUT_MS = 90_000;

/** --prod w argumentach = aplikacja na Vercel (adres z APP_URL), inaczej localhost. */
export const isProd = process.argv.includes("--prod");

/** Wartość argumentu --nazwa=wartość albo null. */
export function argValue(name) {
  const prefix = `--${name}=`;
  const arg = process.argv.find((a) => a.startsWith(prefix));
  return arg ? arg.slice(prefix.length) : null;
}

export function fail(message) {
  console.error(message);
  process.exit(1);
}

/** Wczytuje .env.local wbudowanym process.loadEnvFile (Node 20.12+). */
export function loadEnv() {
  try {
    process.loadEnvFile(".env.local");
  } catch {
    fail("Nie znaleziono pliku .env.local. Uruchom polecenie z głównego folderu projektu.");
  }
}

/** Sekret z .env.local (bez wypisywania wartości). */
export function secretFrom(name) {
  const value = process.env[name]?.trim();
  if (!value) fail(`W .env.local brakuje zmiennej ${name}.`);
  return value;
}

/** Adres aplikacji: localhost albo APP_URL (tylko https, sam adres strony bez ścieżki). */
export function baseUrl() {
  if (!isProd) return LOCAL_URL;
  const raw = process.env.APP_URL?.trim();
  if (!raw) fail("W .env.local brakuje zmiennej APP_URL (adres aplikacji na Vercel, np. https://moja-aplikacja.vercel.app).");
  let url;
  try {
    url = new URL(raw);
  } catch {
    fail(`APP_URL nie jest poprawnym adresem: „${raw}”. Wpisz np. https://moja-aplikacja.vercel.app`);
  }
  // Sekret leci w nagłówku – tylko szyfrowanym połączeniem.
  if (url.protocol !== "https:") fail("APP_URL musi zaczynać się od https://");
  return url.origin;
}

/**
 * Wysyła zapytanie i zwraca { status, body } (body = JSON albo null).
 * Brak odpowiedzi serwera, przekierowanie albo nie-JSON kończą skrypt czytelnym komunikatem.
 */
export async function request(path, init = {}) {
  const target = `${baseUrl()}${path}`;
  let res;
  try {
    res = await fetch(target, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS), redirect: "manual" });
  } catch (error) {
    if (error?.name === "TimeoutError") fail(`Serwer nie odpowiedział w ciągu ${TIMEOUT_MS / 1000} sekund.`);
    fail(
      isProd
        ? "Aplikacja na Vercel nie odpowiada. Sprawdź adres w APP_URL i połączenie z internetem."
        : "Serwer nie odpowiada. Sprawdź, czy działa: npm run dev (http://localhost:3000).",
    );
  }
  if (res.status >= 300 && res.status < 400) {
    fail(`Serwer przekierował zapytanie (${res.headers.get("location") ?? "nieznany adres"}). Sprawdź APP_URL.`);
  }
  let body = null;
  try {
    body = await res.json();
  } catch {
    fail(
      isProd
        ? `Status ${res.status}, ale odpowiedź nie jest JSON-em. Możliwe, że wdrożenie ma włączoną ochronę (Vercel Authentication) albo endpoint nie jest jeszcze opublikowany.`
        : `Status ${res.status}, ale odpowiedź nie jest JSON-em – sprawdź logi serwera.`,
    );
  }
  return { status: res.status, body };
}

export function where() {
  return isProd ? `Vercel (${baseUrl()})` : `lokalnie (${LOCAL_URL})`;
}

/** Wynik sprawdzenia: ✔ / ✘ z opisem; przy niezgodności kod wyjścia 1. */
export function verdict(ok, description) {
  console.log(`\n${ok ? "✔ ZGODNE Z OCZEKIWANIEM" : "✘ NIEZGODNE Z OCZEKIWANIEM"}: ${description}`);
  if (!ok) process.exitCode = 1;
}
