import type { CSSProperties } from "react";
import { loginPath } from "@/lib/authRedirect";
import { PRODUCT_NAME } from "@/lib/product";
import Swiatlo from "./Swiatlo";

/**
 * Strona główna dla osób niezalogowanych (adres /): poradnik, do czego służy aplikacja.
 * Każda sytuacja to osobny ekran: kroki, przykład rozmowy z AI i kształt z punktów światła (Swiatlo.tsx).
 * Przykłady są stałym tekstem. Strona nie wywołuje modelu i nie czyta bazy.
 * Wygląd: app/globals.css, sekcja „Strona główna: światło i kolor”.
 */

const SIGNUP = "/login?konto=nowe";
const LOGIN = "/login";

const PORADNIK = [
  {
    kiedy: "Klient pyta o produkt",
    kroki: ["Wpisz albo podyktuj pytanie klienta.", "Asystent sprawdzi katalog i karty techniczne.", "Dostajesz odpowiedź razem ze źródłem."],
    pytanie: "Jaka jest klasa reakcji na ogień płyty BoardeX?",
    praca: "Czytam kartę techniczną",
    odpowiedz: "BoardeX jest niepalny, ma klasę A1. Źródło: karta techniczna BoardeX.",
    linki: [{ href: "/", nazwa: "Otwórz czat" }],
  },
  {
    kiedy: "W skrzynce czeka dużo zapytań",
    kroki: ["Wklej wiadomości od klientów.", "Asystent ułoży je od najpilniejszej i napisze, dlaczego.", "Do każdej masz szkic odpowiedzi."],
    pytanie: "Na co odpisać najpierw?",
    praca: "Porównuję terminy",
    odpowiedz: "Na zapytanie wykonawcy, który zaczyna montaż w piątek. Szkic odpowiedzi jest gotowy.",
    linki: [
      { href: "/email-triage", nazwa: "Posortuj zapytania" },
      { href: "/analiza", nazwa: "Odpisz na jedną wiadomość" },
    ],
  },
  {
    kiedy: "Potrzebne są posty",
    kroki: ["Wybierz miesiąc.", "Dostajesz plan i szkice na Instagram, LinkedIn i TikTok.", "Popraw tekst i skopiuj go do publikacji."],
    pytanie: "Zaplanuj styczeń dla Dragonwood.",
    praca: "Układam posty, karuzele i rolki",
    odpowiedz: "Plan jest gotowy. Formaty idą na zmianę, a każda rolka ma inny pomysł.",
    linki: [{ href: "/planer", nazwa: "Otwórz planer" }],
  },
  {
    kiedy: "Chcesz wiedzieć, co na rynku",
    kroki: ["Rano otwórz najnowszy przegląd.", "Przeczytasz wiadomości z budownictwa.", "Sprawdzisz kursy EUR i USD oraz pogodę w Rzeszowie."],
    pytanie: "Co nowego w branży?",
    praca: "Zbieram wiadomości i kursy",
    odpowiedz: "Poranny przegląd czeka. Zajmie Ci kilka minut.",
    linki: [{ href: "/briefings", nazwa: "Zobacz briefingi" }],
  },
];

/** Tekst, który pojawia się słowo po słowie, gdy sekcja jest na ekranie. */
function Slowa({ tekst, od }: { tekst: string; od: number }) {
  return tekst.split(" ").map((s, i) => (
    <span key={i} className="ai-slowo" style={{ "--t": `${od + i * 70}ms` } as CSSProperties}>
      {s}{" "}
    </span>
  ));
}

export default function Landing() {
  /* eslint-disable @next/next/no-img-element */
  return (
    <div className="lp">
      <header className="lp-top">
        <nav className="lp-nav lp-wrap" aria-label="Główna">
          <a className="lp-brand" href="/" aria-label={PRODUCT_NAME}>
            <span className="lp-logo">
              <img src="/logo-azzura.svg" alt="" width={30} height={30} />
            </span>
            <span aria-hidden="true">
              <span className="lp-brand-long">Asystent AI </span>Azzura Group
            </span>
          </a>
          <div className="lp-nav-actions">
            <a className="ai-btn ai-btn-small" href={LOGIN}>
              Zaloguj się
            </a>
          </div>
        </nav>
      </header>

      <main className="ai" data-scena="0">
        <div className="ai-tlo">
          <Swiatlo />
        </div>

        <section className="ai-scena ai-hero" data-nr="0" aria-labelledby="ai-h">
          <div className="ai-tekst">
            <h1 id="ai-h">Asystent AI, który zna nasze produkty</h1>
            <p>Czyta karty techniczne, porządkuje zapytania i planuje posty. Ty decydujesz, co wysłać.</p>
            <div className="ai-cta">
              <a className="ai-btn" href={LOGIN}>
                Zaloguj się
              </a>
              <a className="ai-link" href="#poradnik">
                Zobacz, jak pomaga
              </a>
            </div>
          </div>
          <img className="ai-doradca" src="/ludek/caly.webp" alt="Doradca Azzura Group w białym kasku i roboczym ubraniu, z tabletem w ręku" width={540} height={1516} draggable={false} />
        </section>

        {PORADNIK.map((p, i) => (
          <section key={p.kiedy} id={i === 0 ? "poradnik" : undefined} className="ai-scena" data-nr={i + 1} aria-labelledby={`ai-${i}`}>
            <div className="ai-tekst">
              <h2 id={`ai-${i}`}>{p.kiedy}</h2>
              <ol>
                {p.kroki.map((k) => (
                  <li key={k}>{k}</li>
                ))}
              </ol>
              <div className="ai-cta">
                {p.linki.map((l) => (
                  <a key={l.href} className="ai-link" href={loginPath(l.href)}>
                    {l.nazwa}
                  </a>
                ))}
              </div>
            </div>
            <div className="ai-rozmowa" role="group" aria-label="Przykład rozmowy">
              <p className="ai-pytanie">
                <Slowa tekst={p.pytanie} od={500} />
              </p>
              <p className="ai-praca">
                <span className="ai-puls" aria-hidden="true" />
                {p.praca}
              </p>
              <p className="ai-odpowiedz">
                <img src="/ludek/popiersie.webp" alt="" width={76} height={76} />
                <span>
                  <Slowa tekst={p.odpowiedz} od={2500} />
                </span>
              </p>
              <small>Przykład</small>
            </div>
          </section>
        ))}

        <section className="ai-scena ai-koniec" data-nr="5" aria-labelledby="ai-koniec">
          <div className="ai-tekst">
            <h2 id="ai-koniec">Ostatnie słowo należy do Ciebie</h2>
            <p>Asystent przygotowuje szkice. Niczego sam nie wysyła klientom, nie publikuje i nie podaje cen.</p>
            <div className="ai-cta">
              <a className="ai-btn" href={LOGIN}>
                Zaloguj się
              </a>
              <a className="ai-link" href={SIGNUP}>
                Załóż konto
              </a>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
  /* eslint-enable @next/next/no-img-element */
}
