import type { CSSProperties, ReactNode } from "react";
import { loginPath } from "@/lib/authRedirect";
import { PRODUCT_NAME } from "@/lib/product";
import Swiatlo from "./Swiatlo";

/**
 * Strona główna dla osób niezalogowanych (adres /): poradnik, do czego służy aplikacja.
 * Każda sytuacja to osobny ekran: opis, okno z przykładem i kształt z punktów światła (Swiatlo.tsx).
 * Przykłady są stałym tekstem. Strona nie wywołuje modelu i nie czyta bazy.
 * Dane o płytach są wyłącznie z publicznych stron produktów na azzuragroup.com.
 * Wygląd: app/globals.css, sekcja „Strona główna: światło i kolor”.
 */
/* eslint-disable @next/next/no-img-element */

const SIGNUP = "/login?konto=nowe";
const LOGIN = "/login";

const PYTANIA = ["Jaką klasę ogniową ma BoardeX?", "Ile płyt na ścianę?", "Czy Fibrex nadaje się do łazienki?", "Jaka płyta na podłogę?"];

const PLYTY = [
  { zadanie: "Ściana zewnętrzna", nazwa: "BoardeX", opis: "Poszycie pod elewację. Klasa A1, niepalna." },
  { zadanie: "Łazienka", nazwa: "Azzura Fibrex", opis: "Podłoże pod płytki w mokrych pomieszczeniach." },
  { zadanie: "Podłoga", nazwa: "Betopan", opis: "Płyta cementowo-drzazgowa, od 8 do 30\u00a0mm." },
];

const ZAPYTANIA = [
  { temat: "BoardeX na budowę", opis: "Montaż zaczyna się w piątek", kiedy: "Pilne" },
  { temat: "Próbka płyty na elewację", opis: "Wybór materiału w tym tygodniu", kiedy: "Dziś" },
  { temat: "Dostępne grubości Fibrexu", opis: "Bez terminu", kiedy: "Później" },
];

const PRZEGLAD = [
  { nazwa: "Budownictwo", opis: "Najważniejsze wiadomości z branży" },
  { nazwa: "Kursy walut", opis: "EUR i USD" },
  { nazwa: "Pogoda", opis: "Rzeszów, na dziś" },
];

/** Krótkie słowo (a, i, o, w, z…) nie zostaje samo na końcu wiersza. */
const bezSierot = (t: string) => t.replace(/(^|\s)([aiouwz])\s/gi, "$1$2\u00a0");

/** Element okna, który wchodzi po chwili, gdy sekcja jest na ekranie. */
const po = (ms: number) => ({ "--d": `${ms}ms` }) as CSSProperties;

/** Tekst, który pojawia się słowo po słowie, gdy sekcja jest na ekranie. */
function Slowa({ tekst, od }: { tekst: string; od: number }) {
  return tekst.split(" ").map((s, i) => (
    <span key={i} className="ai-slowo" style={{ "--t": `${od + i * 70}ms` } as CSSProperties}>
      {s}{" "}
    </span>
  ));
}

function Pytanie({ od, children }: { od: number; children: string }) {
  return (
    <p className="ai-pytanie ai-krok" style={po(od)}>
      <Slowa tekst={children} od={od + 150} />
    </p>
  );
}

function Praca({ od, children }: { od: number; children: string }) {
  return (
    <p className="ai-praca ai-krok" style={po(od)}>
      <span className="ai-puls" aria-hidden="true" />
      {children}
    </p>
  );
}

const PORADNIK: { kiedy: string; opis: string; kroki: string[]; okno: string; tresc: ReactNode; linki: { href: string; nazwa: string }[] }[] = [
  {
    kiedy: "Klient pyta o płytę. Odpowiedź masz od razu",
    opis: "Nie trzeba szukać w kilku plikach. Pytasz zwykłym zdaniem, a asystent odpowiada konkretem i pokazuje, skąd go wziął.",
    kroki: ["Wpisujesz albo dyktujesz pytanie.", "Asystent sprawdza katalog i karty techniczne.", "Dostajesz odpowiedź ze źródłem."],
    okno: "Czat",
    tresc: (
      <>
        <Pytanie od={300}>Klient pyta o BoardeX 12,5 mm. Co mu odpisać?</Pytanie>
        <Praca od={1300}>Sprawdzam kartę techniczną</Praca>
        <div className="ai-odpowiedz ai-krok" style={po(2100)}>
          <b>Płyta BoardeX, 12,5 mm</b>
          <ul>
            <li>
              Reakcja na ogień: <b>klasa A1, niepalna</b>
            </li>
            <li>
              Wymiary: <b>1200 × 2400 mm</b>
            </li>
            <li>
              Waga: <b>około 10,8 kg/m²</b>
            </li>
          </ul>
          <small>Źródło: azzuragroup.com/produkty/plyta-boardex</small>
        </div>
        <Pytanie od={3300}>Ile płyt na 92 m² ściany?</Pytanie>
        <div className="ai-odpowiedz ai-krok" style={po(4300)}>
          Jedna płyta ma 2,88 m², więc wychodzą <b>32 płyty</b>. Dolicz zapas na docinki.
        </div>
      </>
    ),
    linki: [{ href: "/", nazwa: "Otwórz czat" }],
  },
  {
    kiedy: "Każda płyta ma swoje zadanie",
    opis: "Ściana, łazienka i podłoga stawiają inne wymagania. Asystent zestawia materiały obok siebie, więc łatwiej wytłumaczyć klientowi różnicę.",
    kroki: ["Opisujesz, co powstaje.", "Asystent porównuje płyty z katalogu.", "Wybierasz tę, która pasuje do projektu."],
    okno: "Dobór płyty",
    tresc: (
      <>
        <Pytanie od={300}>Dom szkieletowy: ściana zewnętrzna, łazienka i podłoga. Jakie płyty?</Pytanie>
        <Praca od={1500}>Porównuję materiały</Praca>
        <ul className="ai-plyty">
          {PLYTY.map((p, i) => (
            <li key={p.nazwa} className="ai-krok" style={po(2200 + i * 450)}>
              <small>{p.zadanie}</small>
              <b>{p.nazwa}</b>
              <span>{bezSierot(p.opis)}</span>
            </li>
          ))}
        </ul>
      </>
    ),
    linki: [{ href: "/", nazwa: "Zapytaj o płytę" }],
  },
  {
    kiedy: "Najpilniejsze zapytanie jest na górze",
    opis: "Rano w skrzynce czeka kilka wiadomości i każda wygląda na ważną. Asystent układa je w kolejności i od razu proponuje odpowiedź.",
    kroki: ["Wklejasz wiadomości.", "Widzisz kolejność i jej powód.", "Poprawiasz szkic i wysyłasz go samodzielnie."],
    okno: "Zapytania",
    tresc: (
      <>
        <ul className="ai-lista">
          {ZAPYTANIA.map((z, i) => (
            <li key={z.temat} className="ai-krok" style={po(400 + i * 400)}>
              <span>
                <b>{z.temat}</b>
                {z.opis}
              </span>
              <em data-pilne={i === 0 || undefined}>{z.kiedy}</em>
            </li>
          ))}
        </ul>
        <Praca od={1900}>Piszę szkic odpowiedzi</Praca>
        <div className="ai-odpowiedz ai-krok" style={po(2700)}>
          <b>Szkic odpowiedzi</b>
          <p>
            <Slowa tekst="Dzień dobry, płyta BoardeX jest niepalna (klasa A1) i ma grubość 12,5 albo 15 mm. Ile metrów ściany jest do obłożenia?" od={2900} />
          </p>
        </div>
      </>
    ),
    linki: [
      { href: "/email-triage", nazwa: "Posortuj zapytania" },
      { href: "/analiza", nazwa: "Odpisz na jedną wiadomość" },
    ],
  },
  {
    kiedy: "Z budowy prosto do posta",
    opis: "Zdjęcia z realizacji nie muszą leżeć w telefonie. Wybierasz miesiąc, a asystent proponuje posty, karuzele i rolki razem z opisem.",
    kroki: ["Wybierasz miesiąc.", "Dostajesz plan ze zdjęciami i tekstem.", "Zmieniasz, co chcesz, i zatwierdzasz."],
    okno: "Planer",
    tresc: (
      <>
        <Pytanie od={300}>Zaplanuj posty o domach z płytą BoardeX.</Pytanie>
        <Praca od={1200}>Układam posty, karuzele i rolki</Praca>
        <ul className="ai-posty">
          <li className="ai-krok" style={po(1900)}>
            <img src="/start/post-plyty.webp" alt="Domy obłożone pomarańczowymi płytami BoardeX" width={560} height={420} loading="lazy" />
            <small>Post</small>
            <b>Ściany już stoją</b>
          </li>
          <li className="ai-krok" style={po(2300)}>
            <img src="/start/post-szkielet.webp" alt="Stalowy szkielet domów w trakcie budowy" width={560} height={420} loading="lazy" />
            <small>Karuzela</small>
            <b>Od szkieletu do elewacji</b>
          </li>
        </ul>
        <div className="ai-odpowiedz ai-krok" style={po(3000)}>
          <Slowa tekst="Najpierw szkielet, potem płyta, na końcu elewacja. Zobacz, jak dom rośnie krok po kroku." od={3150} />
        </div>
      </>
    ),
    linki: [{ href: "/planer", nazwa: "Otwórz planer" }],
  },
  {
    kiedy: "Poranek zaczyna się od przeglądu",
    opis: "Zanim zadzwoni pierwszy klient, wiesz, co słychać w budownictwie. Bez otwierania dziesięciu stron.",
    kroki: ["Otwierasz najnowszy przegląd.", "Czytasz go przy kawie.", "Pytasz asystenta o szczegóły."],
    okno: "Poranny przegląd",
    tresc: (
      <>
        <ul className="ai-lista">
          {PRZEGLAD.map((p, i) => (
            <li key={p.nazwa} className="ai-krok ai-gotowe" style={po(400 + i * 400)}>
              <span>
                <b>{p.nazwa}</b>
                {p.opis}
              </span>
            </li>
          ))}
        </ul>
        <Pytanie od={1900}>Czym różni się poszycie od elewacji?</Pytanie>
        <div className="ai-odpowiedz ai-krok" style={po(3000)}>
          <Slowa tekst="Poszycie usztywnia i osłania konstrukcję. Elewacja to warstwa, którą widać z zewnątrz." od={3150} />
        </div>
      </>
    ),
    linki: [{ href: "/briefings", nazwa: "Zobacz briefingi" }],
  },
];

export default function Landing() {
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
            <p>Pytasz o płytę, elewację albo podłogę i dostajesz odpowiedź ze źródłem. Asystent porządkuje też zapytania i przygotowuje posty, a Ty decydujesz, co z tym zrobić.</p>
            <div className="ai-cta">
              <a className="ai-btn" href={LOGIN}>
                Zaloguj się
              </a>
              <a className="ai-link" href="#poradnik">
                Zobacz, jak pomaga
              </a>
            </div>
          </div>
          <ul className="ai-chmurki" aria-label="Przykładowe pytania">
            {PYTANIA.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
          <img className="ai-doradca" src="/ludek/caly.webp" alt="Doradca Azzura Group w białym kasku i roboczym ubraniu, z tabletem w ręku" width={540} height={1516} draggable={false} />
        </section>

        {PORADNIK.map((p, i) => (
          <section key={p.kiedy} id={i === 0 ? "poradnik" : undefined} className={i % 2 ? "ai-scena ai-lewo" : "ai-scena"} data-nr={i + 1} aria-labelledby={`ai-${i}`}>
            <div className="ai-tekst">
              <h2 id={`ai-${i}`}>{bezSierot(p.kiedy)}</h2>
              <p>{bezSierot(p.opis)}</p>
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
            <div className="ai-okno" role="group" aria-label={`Przykład: ${p.okno}`}>
              <div className="ai-pasek">
                <img src="/logo-azzura.svg" alt="" width={24} height={24} />
                {p.okno}
                <small>Przykład</small>
              </div>
              <div className="ai-wnetrze">{p.tresc}</div>
            </div>
          </section>
        ))}

        <section className="ai-scena ai-koniec" data-nr="6" aria-labelledby="ai-koniec">
          <div className="ai-tekst">
            <h2 id="ai-koniec">Ostatnie słowo należy do Ciebie</h2>
            <p>Asystent szuka, porównuje i pisze szkice. Sam niczego nie wysyła klientom, nie publikuje i nie podaje cen. Każdą odpowiedź zatwierdza człowiek.</p>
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
}
