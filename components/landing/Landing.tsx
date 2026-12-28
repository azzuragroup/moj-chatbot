import ThemeToggle from "@/components/ThemeToggle";
import { loginPath } from "@/lib/authRedirect";
import { PRODUCT_NAME } from "@/lib/product";
import RevealController from "./RevealController";

/**
 * Strona główna dla osób niezalogowanych (adres /): krótki poradnik, do czego służy aplikacja.
 * Sam tekst i dwa zdjęcia z budowy (public/start). Nie wywołuje modelu i nie czyta bazy.
 * Wygląd: app/globals.css, sekcje „Strona powitalna” oraz „Poradnik”.
 */

const SIGNUP = "/login?konto=nowe";
const LOGIN = "/login";

const PORADNIK = [
  {
    kiedy: "Klient pyta o produkt",
    narzedzie: "Czat",
    href: "/",
    kroki: [
      "Wpisz pytanie tak, jak zadał je klient. Możesz też je podyktować.",
      "Asystent sprawdzi katalog i karty techniczne.",
      "Dostajesz odpowiedź i link do strony produktu.",
    ],
  },
  {
    kiedy: "W skrzynce czeka dużo zapytań",
    narzedzie: "Sortowanie maili",
    href: "/email-triage",
    kroki: [
      "Wklej zapytania z ostatnich dni.",
      "Asystent ułoży je od najpilniejszego i napisze, dlaczego.",
      "Do każdego masz kolejny krok i szkic odpowiedzi.",
    ],
  },
  {
    kiedy: "Trzeba odpisać na jedną wiadomość",
    narzedzie: "Analiza wiadomości",
    href: "/analiza",
    kroki: ["Wklej wiadomość od klienta.", "Asystent przygotuje szkic odpowiedzi.", "Popraw go i wyślij ze swojej skrzynki."],
  },
  {
    kiedy: "Potrzebne są posty na social media",
    narzedzie: "Planer social media",
    href: "/planer",
    kroki: ["Wybierz miesiąc.", "Dostajesz plan i szkice na Instagram, LinkedIn i TikTok.", "Sprawdź tekst, popraw go i skopiuj do publikacji."],
  },
  {
    kiedy: "Chcesz wiedzieć, co słychać na rynku",
    narzedzie: "Briefingi",
    href: "/briefings",
    kroki: ["Rano otwórz najnowszy przegląd.", "Znajdziesz w nim wiadomości z branży budowlanej oraz kursy EUR i USD.", "Jest też pogoda w Rzeszowie."],
  },
];

function Logo() {
  return (
    <span className="lp-logo">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo-azzura.svg" alt="" width={30} height={30} />
    </span>
  );
}

export default function Landing() {
  /* eslint-disable @next/next/no-img-element */
  return (
    <div className="lp">
      <RevealController />
      <header className="lp-top">
        <nav className="lp-nav lp-wrap" aria-label="Główna">
          <a className="lp-brand" href="/" aria-label={PRODUCT_NAME}>
            <Logo />
            <span aria-hidden="true">
              <span className="lp-brand-long">Asystent AI </span>Azzura Group
            </span>
          </a>
          <div className="lp-nav-actions">
            <ThemeToggle compact />
            <a className="lp-btn lp-btn-ghost" href={LOGIN}>
              Zaloguj się
            </a>
          </div>
        </nav>
      </header>

      <main>
        <section className="st-hero" aria-labelledby="st-h">
          <div className="st-copy">
            <h1 id="st-h">Asystent, który zna nasze produkty</h1>
            <p>Pomaga odpowiadać klientom, porządkuje zapytania i planuje posty.</p>
            <div className="st-cta">
              <a className="st-btn" href={LOGIN}>
                Zaloguj się
              </a>
              <a className="st-link" href="#poradnik">
                Zobacz, jak działa
              </a>
            </div>
          </div>
          <div className="st-stage">
            <div className="st-scene" aria-hidden="true">
              <img className="st-photo st-photo-frame" src="/start/budowa-szkielet.webp" alt="" />
              <img className="st-photo st-photo-boards" src="/start/budowa-plyty.webp" alt="" />
              <span className="st-edge" />
            </div>
            <img className="st-man" src="/ludek/doradca.webp" alt="Doradca Azzura Group w białym kasku, z tabletem w ręku" width={560} height={1060} draggable={false} />
          </div>
        </section>

        <section id="poradnik" className="lp-section st-guide" aria-labelledby="st-guide-h">
          <div className="lp-wrap">
            <div className="lp-section-head" data-reveal="up">
              <h2 id="st-guide-h" className="lp-h2">
                Do czego służy ta aplikacja
              </h2>
              <p className="lp-muted">Wybierz sytuację i zobacz, co zrobić krok po kroku.</p>
            </div>
            <div className="st-list">
              {PORADNIK.map((p, i) => (
                <details key={p.href} name="poradnik" open={i === 0}>
                  <summary>
                    <span>{p.kiedy}</span>
                    <span className="st-plus" aria-hidden="true" />
                  </summary>
                  <div className="st-steps">
                    <ol>
                      {p.kroki.map((k) => (
                        <li key={k}>{k}</li>
                      ))}
                    </ol>
                    <a href={loginPath(p.href)}>Otwórz: {p.narzedzie}</a>
                  </div>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className="st-end" aria-labelledby="st-end-h">
          <div className="lp-wrap st-end-inner">
            <h2 id="st-end-h" className="lp-h2">
              Ostatnie słowo należy do Ciebie
            </h2>
            <div>
              <p>Asystent przygotowuje szkice. Niczego sam nie wysyła klientom, nie publikuje i nie podaje cen. Zanim coś wyślesz, sprawdź tekst.</p>
              <div className="st-cta">
                <a className="st-btn" href={LOGIN}>
                  Zaloguj się
                </a>
                <a className="st-link" href={SIGNUP}>
                  Załóż konto
                </a>
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
  /* eslint-enable @next/next/no-img-element */
}
