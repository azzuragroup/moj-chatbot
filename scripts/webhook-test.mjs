// Zdarzenie testowe evt-101: npm run webhook:test (na Vercel: npm run webhook:test -- --prod)
// Pierwsze wysłanie tworzy notatkę, każde kolejne dostaje odpowiedź „powtórka” z numerem wpisu.
import { loadEnv, request, secretFrom, where } from "./lib.mjs";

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

loadEnv();
const secret = secretFrom("WEBHOOK_SECRET");

console.log(`Wysyłam zdarzenie ${EVENT.event_id} (${EVENT.type}) – ${where()} … (to może potrwać do minuty)`);
const { status, body } = await request("/api/webhook", {
  method: "POST",
  headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
  body: JSON.stringify(EVENT),
});
console.log(`Status odpowiedzi: ${status}`);

if (body?.ok && body.powtorka) {
  console.log(`${body.message}\n`);
  console.log(body.briefing?.content ?? "");
} else if (body?.ok && body.briefing) {
  console.log(`Zapisano notatkę nr ${body.wpis} (${body.briefing.created_at}, wyzwalacz: ${body.briefing.trigger_type}).\n`);
  console.log(body.briefing.content);
} else {
  console.error(`Błąd: ${body?.message ?? "nieznany"}`);
  process.exitCode = 1;
}
