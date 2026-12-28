import { NavIconSvg } from "@/components/NavIcons";
import { NAV_GROUPS } from "@/components/nav";
import ThemeToggle from "@/components/ThemeToggle";
import { loginPath } from "@/lib/authRedirect";
import { PRODUCT_NAME, TRIAGE_EXAMPLE, TRIAGE_EXAMPLE_REASON } from "@/lib/product";
import AppTour from "./AppTour";
import RevealController from "./RevealController";
import TriageDemo from "./TriageDemo";

/**
 * Strona główna dla osób niezalogowanych (adres /): wejście do aplikacji i przegląd wszystkich narzędzi.
 * Lista narzędzi bierze się z menu (components/nav.ts), więc zawsze zgadza się z aplikacją.
 * Nie wywołuje modelu i nie czyta bazy. Wygląd: app/globals.css, sekcja „Strona powitalna”.
 */

const SIGNUP = "/login?konto=nowe";
const LOGIN = "/login";

// Narzędzia tylko dla administratora nie pokazują się na stronie bez logowania.
const GROUPS = NAV_GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => !i.adminOnly) })).filter((g) => g.items.length);
const LINKS = Object.fromEntries(GROUPS.flatMap((g) => g.items.map((i) => [i.href, loginPath(i.href)])));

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

const FAQ = [
  {
    q: "Czy muszę coś instalować?",
    a: "Nie. Asystent działa w przeglądarce, na komputerze i na telefonie. Logujesz się e-mailem i hasłem albo kontem Google.",
  },
  {
    q: "Co dzieje się z moimi danymi?",
    a: "Rozmowy, profil i notatki widzi tylko Twoje konto, a poranne briefingi są wspólne dla zespołu. Pytanie trafia do usługi AI, która przygotowuje odpowiedź. Aplikacja niczego nie wysyła klientom i niczego sama nie publikuje. Przygotowuje szkice do sprawdzenia.",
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
        <section className="lp-hero" aria-labelledby="lp-hero-h">
          <DepthBackground />
          <div className="lp-hero-inner lp-wrap">
            <div className="lp-hero-head">
              <h1 id="lp-hero-h" className="lp-h1">
                <span>Zapytania, produkty i{"\u00a0"}social{"\u00a0"}media.</span> <span className="lp-h1-accent">W jednej aplikacji.</span>
              </h1>
            </div>
            <div className="lp-hero-copy">
              <p className="lp-lead">Narzędzia dla sprzedaży i marketingu Azzura Group. Kliknij jedno z nich i zobacz, co robi.</p>
              <div className="lp-cta-row">
                <a className="lp-btn lp-btn-primary lp-btn-big" href={LOGIN}>
                  Zaloguj się
                </a>
                <a className="lp-link-light" href={SIGNUP}>
                  Załóż konto
                </a>
              </div>
            </div>
            <div className="lp-hero-demo">
              <AppTour links={LINKS} triage={<TriageDemo mails={TRIAGE_EXAMPLE} reason={TRIAGE_EXAMPLE_REASON} />} />
            </div>
          </div>
        </section>

        <section className="lp-section" aria-labelledby="lp-tools-h">
          <div className="lp-wrap">
            <div className="lp-section-head" data-reveal="up">
              <h2 id="lp-tools-h" className="lp-h2">
                Wszystko, co jest w środku
              </h2>
              <p className="lp-muted">Układ jest taki sam jak w menu aplikacji. Po zalogowaniu wejdziesz prosto do wybranego narzędzia.</p>
            </div>
            <div className="lp-tools">
              {GROUPS.map((g) => (
                <section key={g.label} className="lp-tools-group" aria-labelledby={`lp-tools-${g.label}`}>
                  <h3 id={`lp-tools-${g.label}`}>{g.label}</h3>
                  <ul>
                    {g.items.map((i) => (
                      <li key={i.href}>
                        <a href={LINKS[i.href]}>
                          <NavIconSvg name={i.icon} />
                          <span>
                            <strong>{i.label}</strong>
                            <span>{i.description}</span>
                          </span>
                        </a>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          </div>
        </section>

        {/* ---------- Pytania i odpowiedzi ---------- */}
        <section className="lp-section lp-faq lp-section-alt" aria-labelledby="lp-faq-h">
          <div className="lp-wrap lp-faq-grid">
            <div className="lp-faq-head" data-reveal="up">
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
