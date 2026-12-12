import { NavIconSvg } from "@/components/NavIcons";
import { EXAMPLE_QUESTION, PRODUCT_NAME, TRIAGE_EXAMPLE, TRIAGE_EXAMPLE_REASON } from "@/lib/product";
import ThemeToggle from "@/components/ThemeToggle";
import RevealController from "./RevealController";
import TriageDemo from "./TriageDemo";

/**
 * Strona powitalna dla osób niezalogowanych (adres /). Treść zgodna z PRODUKT.md i z tym,
 * co naprawdę jest w aplikacji. Nie wywołuje modelu i nie czyta bazy – to zwykła strona.
 * Wygląd: app/globals.css, sekcja „Strona powitalna” (zmienne --lp-* w jednym miejscu).
 */

const SIGNUP = "/login?konto=nowe";
const LOGIN = "/login";

/** Przycisk „Zacznij za darmo” – ten sam na górze i na dole strony. */
function StartButton({ big = false }: { big?: boolean }) {
  return (
    <a className={`lp-btn lp-btn-primary${big ? " lp-btn-big" : ""}`} href={SIGNUP}>
      Zacznij za darmo
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M5 12h14M13 6l6 6-6 6" />
      </svg>
    </a>
  );
}

function Logo() {
  return (
    <span className="lp-logo">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo-azzura.svg" alt="" width={30} height={30} />
    </span>
  );
}

/** Tło z głębią: siatka i miękkie plamy światła w powolnym ruchu (bez ruchu przy ograniczonych animacjach). */
function DepthBackground() {
  return (
    <div className="lp-depth" aria-hidden="true">
      <svg className="lp-grid" width="100%" height="100%">
        <defs>
          <pattern id="lp-grid-pattern" width="44" height="44" patternUnits="userSpaceOnUse">
            <path d="M44 0H0V44" fill="none" stroke="currentColor" strokeWidth="1" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#lp-grid-pattern)" />
      </svg>
      <span className="lp-orb lp-orb-1" />
      <span className="lp-orb lp-orb-2" />
      <span className="lp-orb lp-orb-3" />
    </div>
  );
}

const TODAY = [
  "Zapytania ofertowe giną w skrzynce między innymi mailami.",
  "Klient pyta o parametry, a Ty szukasz ich w kartach i katalogach.",
  "Na śledzenie rynku zwykle brakuje czasu.",
];

const WITH_AGENT = [
  "Wklejone maile dostają priorytet, a pilne są na początku listy.",
  "Pytasz własnymi słowami i dostajesz odpowiedź z linkiem do strony produktu.",
  "Rano czeka krótki przegląd: pogoda, kursy walut i wiadomości z branży.",
];

const STEPS = [
  { title: "Załóż konto", text: "Wystarczy e-mail i hasło albo konto Google." },
  { title: "Kliknij przykład", text: "W czacie czeka gotowe pytanie. Jedno kliknięcie pokazuje, jak asystent odpowiada." },
  { title: "Zadaj własne pytanie", text: "Pytaj tak, jak pytasz kolegę z działu technicznego." },
];

const PEOPLE = [
  {
    role: "Handlowiec",
    text: "Po dniu w terenie w skrzynce czeka kilka nowych zapytań. Wklejasz je i widzisz, od którego zacząć.",
  },
  {
    role: "Doradca techniczny",
    text: "Klient przy telefonie pyta, czy płyta nadaje się na elewację wentylowaną. Odpowiedź z karty produktu sprawdzasz, nie kończąc rozmowy.",
  },
  {
    role: "Zespół sprzedaży",
    text: "Przed poranną odprawą kursy euro i dolara oraz wiadomości z branży są już zebrane w jednym miejscu.",
  },
];

const FAQ = [
  {
    q: "Czy muszę coś instalować?",
    a: "Nie. Asystent działa w przeglądarce, na komputerze i na telefonie. Logujesz się e-mailem i hasłem albo kontem Google.",
  },
  {
    q: "Co dzieje się z moimi danymi?",
    a: "Rozmowy, profil i notatki widzi tylko Twoje konto, a poranne briefingi są wspólne dla zespołu. Pytanie trafia do usługi AI, która przygotowuje odpowiedź. Asystent niczego nie wysyła klientom – przygotowuje szkice do sprawdzenia.",
  },
  {
    q: "Skąd asystent bierze dane o produktach?",
    a: "Z katalogu produktów Azzura Group zapisanego w aplikacji. Do odpowiedzi dołącza link do strony produktu. Jeśli jakiejś informacji nie ma w katalogu, mówi o tym wprost zamiast zgadywać.",
  },
  {
    q: "Jakie są limity?",
    a: "Każda osoba ma limit pytań na godzinę i dzienny limit pracy asystenta. Gdy go przekroczysz, aplikacja pokaże, za ile czasu możesz wrócić.",
  },
];

export default function Landing() {
  return (
    <div className="lp">
      <RevealController />
      {/* ---------- Pasek u góry (nad tłem pierwszej sekcji) ---------- */}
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
            <a className="lp-nav-link" href={LOGIN}>
              Zaloguj się
            </a>
            <a className="lp-btn lp-btn-ghost lp-nav-cta" href={SIGNUP}>
              Zacznij za darmo
            </a>
          </div>
        </nav>
      </header>

      <main>
        {/* ---------- Góra strony ---------- */}
        <section className="lp-hero" aria-labelledby="lp-hero-h">
          <DepthBackground />
          <div className="lp-hero-inner lp-wrap">
            <div className="lp-hero-head">
              <p className="lp-eyebrow">Dla handlowców i doradców technicznych Azzura Group</p>
              <h1 id="lp-hero-h" className="lp-h1">
                <span>Najpierw pilne zapytania.</span> <span className="lp-h1-accent">Potem cała reszta.</span>
              </h1>
            </div>
            <div className="lp-hero-copy">
              <p className="lp-lead">
                Asystent ocenia pilność każdego zapytania ofertowego i podpowiada, co zrobić dalej. Odpowiada też na
                pytania o produkty Azzura z katalogu, a co rano przygotowuje przegląd rynku.
              </p>
              <div className="lp-cta-row">
                <StartButton big />
                <a className="lp-link-light" href={LOGIN}>
                  Mam już konto
                </a>
              </div>
              <p className="lp-hero-note">Działa w przeglądarce. Bez instalowania.</p>
            </div>

            <div className="lp-hero-demo">
              <TriageDemo mails={TRIAGE_EXAMPLE} reason={TRIAGE_EXAMPLE_REASON} />
            </div>
          </div>
        </section>

        {/* ---------- Problem i rezultat ---------- */}
        <section className="lp-section lp-compare" aria-labelledby="lp-compare-h">
          <div className="lp-wrap">
            <div className="lp-section-head" data-reveal="up">
              <p className="lp-kicker">Problem i rezultat</p>
              <h2 id="lp-compare-h" className="lp-h2">
                Mniej szukania. Więcej czasu dla klienta.
              </h2>
            </div>

            <div className="lp-compare-grid">
              <div className="lp-compare-col lp-compare-today" data-reveal="left">
                <h3 className="lp-compare-label">Dziś</h3>
                <ul>
                  {TODAY.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ul>
              </div>
              <div className="lp-compare-arrow" aria-hidden="true" data-reveal="fade">
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M5 12h14M13 6l6 6-6 6" />
                </svg>
              </div>
              <div className="lp-compare-col lp-compare-after" data-reveal="right">
                <h3 className="lp-compare-label">Z asystentem</h3>
                <ul>
                  {WITH_AGENT.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* ---------- Trzy rzeczy, które agent potrafi ---------- */}
        <section className="lp-section lp-features" aria-labelledby="lp-features-h">
          <div className="lp-wrap">
            <div className="lp-section-head lp-section-head-wide" data-reveal="up">
              <p className="lp-kicker">Co potrafi</p>
              <h2 id="lp-features-h" className="lp-h2">
                Trzy rzeczy, które asystent robi najlepiej
              </h2>
            </div>

            <div className="lp-bento">
              <article className="lp-card lp-card-main" data-reveal="scale">
                <div className="lp-card-text">
                  <span className="lp-card-icon">
                    <NavIconSvg name="chat" />
                  </span>
                  <h3 className="lp-h3">Odpowiedzi o produktach</h3>
                  <p>
                    Klasa ogniowa, wymiary, zastosowania – asystent odpowiada na podstawie katalogu produktów Azzura
                    Group, a czego tam nie ma, nie zgaduje.
                  </p>
                </div>
                <div className="lp-mini-chat" aria-hidden="true">
                  <span className="lp-mini-q">Do czego nadaje się płyta BoardeX?</span>
                  <span className="lp-mini-a">
                    <span className="lp-bar lp-bar-90" />
                    <span className="lp-bar lp-bar-75" />
                    <span className="lp-bar lp-bar-50" />
                    <span className="lp-mini-link">Strona produktu →</span>
                  </span>
                </div>
              </article>

              <article className="lp-card lp-card-triage" data-reveal="up" style={{ ["--d" as string]: "90ms" }}>
                <span className="lp-card-icon">
                  <NavIconSvg name="triage" />
                </span>
                <h3 className="lp-h3">Zapytania według pilności</h3>
                <p>
                  Wklejasz maile od klientów, a asystent nadaje każdemu priorytet, uzasadnia go i przygotowuje szkic
                  odpowiedzi do sprawdzenia.
                </p>
                <ul className="lp-mini-list" aria-hidden="true">
                  <li>
                    <span className="lp-bar lp-bar-60" />
                    <span className="lp-pill lp-pill-high">wysoki</span>
                  </li>
                  <li>
                    <span className="lp-bar lp-bar-75" />
                    <span className="lp-pill lp-pill-mid">średni</span>
                  </li>
                  <li>
                    <span className="lp-bar lp-bar-50" />
                    <span className="lp-pill lp-pill-low">niski</span>
                  </li>
                </ul>
              </article>

              <article className="lp-card lp-card-brief" data-reveal="up" style={{ ["--d" as string]: "180ms" }}>
                <span className="lp-card-icon">
                  <NavIconSvg name="briefings" />
                </span>
                <h3 className="lp-h3">Poranny przegląd rynku</h3>
                <p>
                  Co rano czeka briefing: pogoda w Rzeszowie, kursy EUR i USD według NBP i najnowsze wiadomości z branży
                  budowlanej.
                </p>
                <ul className="lp-mini-brief" aria-hidden="true">
                  <li>Pogoda · Rzeszów</li>
                  <li>Kursy · EUR, USD</li>
                  <li>Wiadomości z branży</li>
                </ul>
              </article>
            </div>
          </div>
        </section>

        {/* ---------- Jak to działa ---------- */}
        <section className="lp-section lp-steps" aria-labelledby="lp-steps-h">
          <div className="lp-wrap">
            <div className="lp-section-head" data-reveal="up">
              <p className="lp-kicker">Jak to działa</p>
              <h2 id="lp-steps-h" className="lp-h2">
                Pierwsza odpowiedź w trzech krokach
              </h2>
            </div>

            <ol className="lp-timeline" data-reveal="line">
              {STEPS.map((s, i) => (
                <li key={s.title} className="lp-step" data-reveal="up" style={{ ["--d" as string]: `${120 + i * 140}ms` }}>
                  <span className="lp-step-nr" aria-hidden="true">
                    {i + 1}
                  </span>
                  <h3 className="lp-h3">{s.title}</h3>
                  <p>{s.text}</p>
                  {i === 1 && <span className="lp-step-example">„{EXAMPLE_QUESTION}”</span>}
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* ---------- Dla kogo ---------- */}
        <section className="lp-section lp-people" aria-labelledby="lp-people-h">
          <div className="lp-wrap lp-people-grid">
            <div className="lp-people-head" data-reveal="left">
              <p className="lp-kicker">Dla kogo</p>
              <h2 id="lp-people-h" className="lp-h2">
                Dla tych, którzy rozmawiają z klientami
              </h2>
              <p className="lp-muted">Handlowcy i doradcy techniczni Azzura Group – w biurze i w terenie.</p>
            </div>
            <ul className="lp-people-list">
              {PEOPLE.map((p, i) => (
                <li key={p.role} className="lp-person" data-reveal="right" style={{ ["--d" as string]: `${i * 110}ms` }}>
                  <span className="lp-person-role">{p.role}</span>
                  <p>{p.text}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* ---------- Pytania i odpowiedzi ---------- */}
        <section className="lp-section lp-faq" aria-labelledby="lp-faq-h">
          <div className="lp-wrap lp-faq-grid">
            <div className="lp-faq-head" data-reveal="up">
              <p className="lp-kicker">Pytania i odpowiedzi</p>
              <h2 id="lp-faq-h" className="lp-h2">
                Zanim zaczniesz
              </h2>
            </div>
            <div className="lp-faq-list" data-reveal="fade">
              {FAQ.map((f, i) => (
                <details key={f.q} className="lp-qa" open={i === 0}>
                  <summary>
                    <span>{f.q}</span>
                    <span className="lp-qa-icon" aria-hidden="true" />
                  </summary>
                  <p>{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* ---------- Dół strony ---------- */}
        <section className="lp-final" aria-labelledby="lp-final-h">
          <DepthBackground />
          <div className="lp-wrap lp-final-inner" data-reveal="scale">
            <h2 id="lp-final-h" className="lp-h2 lp-final-h">
              Zacznij od zapytań, które czekają w skrzynce.
            </h2>
            <p className="lp-final-lead">Załóż konto, wklej kilka maili od klientów i zobacz, od którego zacząć.</p>
            <StartButton big />
          </div>
        </section>
      </main>

      <footer className="lp-footer">
        <div className="lp-wrap lp-footer-inner">
          <span className="lp-brand">
            <Logo />
            <span>{PRODUCT_NAME}</span>
          </span>
          <a className="lp-footer-link" href={LOGIN}>
            Zaloguj się
          </a>
        </div>
      </footer>
    </div>
  );
}
