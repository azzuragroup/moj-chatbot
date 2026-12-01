// Ręczne wywołanie porannego briefingu:
//   npm run briefing:test  – lokalnie, http://localhost:3000
//   npm run briefing:prod  – aplikacja na Vercel, adres ze zmiennej APP_URL w .env.local
// Symulowana awaria źródła (tylko lokalnie, przy npm run dev; na produkcji ignorowana):
//   npm run briefing:test -- --awaria=kursy          (albo pogoda, wiadomosci, np. pogoda,kursy)
//   npm run briefing:test -- --awaria=wszystko       (żadne źródło → wpis ze statusem „błąd”)
import { argValue, isProd, loadEnv, request, secretFrom, where } from "./lib.mjs";

loadEnv();
const secret = secretFrom("CRON_SECRET");
const outage = argValue("awaria");

console.log(`Wywołuję /api/cron/morning – ${where()} … (to może potrwać do minuty)`);
if (outage) {
  console.log(
    isProd
      ? `Symulowana awaria „${outage}”: na produkcji serwer ją ignoruje – briefing powstanie normalnie.`
      : `Symulowana awaria źródła: ${outage} (działa tylko przy npm run dev).`,
  );
}

const { status, body } = await request("/api/cron/morning", {
  headers: { Authorization: `Bearer ${secret}`, ...(outage ? { "x-symuluj-awarie": outage } : {}) },
});
console.log(`Status odpowiedzi: ${status}`);

const b = body?.briefing;
if (b) {
  console.log(`Wpis nr ${b.id} (${b.created_at}), wyzwalacz: ${b.trigger_type}, status: ${b.status}.`);
}
if (!body?.ok) console.error(`Błąd: ${body?.message ?? "nieznany"}`);
if (b) console.log(`\n${b.content}`);
if (!body?.ok) process.exitCode = 1;
