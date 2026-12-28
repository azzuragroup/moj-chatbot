"use client";

import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { NavIconSvg } from "@/components/NavIcons";
import type { NavIcon } from "@/components/nav";
import { EXAMPLE_QUESTION } from "@/lib/product";

type Screen = { icon: NavIcon; label: string; title: string; text: string; href: string; view: ReactNode };

const PLAN = [
  { dzien: "pon. 4", kanal: "Instagram", format: "rolka", nazwa: "Rolka", tytul: "Elewacja z drewna opalanego" },
  { dzien: "wt. 5", kanal: "Instagram", format: "karuzela", nazwa: "Karuzela", tytul: "Co znaczy GM-F H1 R na płycie" },
  { dzien: "czw. 7", kanal: "LinkedIn", format: "post", nazwa: "Post", tytul: "Ściana od środka: warstwy" },
];

/**
 * Okno aplikacji na stronie głównej: po lewej narzędzia, po prawej przykład działania.
 * Zwykły tekst, bez modelu i bez bazy. `links` to adresy logowania z powrotem do narzędzia.
 */
export default function AppTour({ triage, links }: { triage: ReactNode; links: Record<string, string> }) {
  const [active, setActive] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);

  const screens: Screen[] = [
    {
      icon: "triage",
      label: "Sortowanie maili",
      title: "Od którego maila zacząć",
      text: "Wklejasz zapytania z ostatnich dni. Każde dostaje pilność, uzasadnienie i szkic odpowiedzi.",
      href: "/email-triage",
      view: triage,
    },
    {
      icon: "chat",
      label: "Czat o produktach",
      title: "Odpowiedź o produkcie, zanim klient odłoży słuchawkę",
      text: "Pytasz własnymi słowami, także głosem. Asystent szuka w katalogu i kartach technicznych.",
      href: "/",
      view: (
        <div className="lp-shot lp-shot-chat">
          <p className="lp-mini-q">{EXAMPLE_QUESTION}</p>
          <div className="lp-shot-answer">
            <p>Klasa A1, czyli płyta niepalna. Nadaje się na elewacje wentylowane, sufity podwieszane, ścianki działowe i konstrukcje suchej zabudowy.</p>
            <span className="lp-shot-chip">Strona produktu BoardeX</span>
          </div>
        </div>
      ),
    },
    {
      icon: "analyze",
      label: "Analiza wiadomości",
      title: "Szkic odpowiedzi na jedną wiadomość",
      text: "Wklejasz wiadomość klienta, a dostajesz gotowy tekst do sprawdzenia i wysłania ze swojej skrzynki.",
      href: "/analiza",
      view: (
        <div className="lp-shot lp-shot-pair">
          <div>
            <strong>Wiadomość klienta</strong>
            <p>Dzień dobry, potrzebuję płyt na elewację hali. Kiedy możecie dostarczyć?</p>
          </div>
          <div>
            <strong>Szkic odpowiedzi</strong>
            <p>Dzień dobry, dziękujemy za zapytanie. Żeby przygotować ofertę, prosimy o powierzchnię elewacji, miejsce dostawy i termin, na który płyty mają być na budowie.</p>
          </div>
        </div>
      ),
    },
    {
      icon: "planner",
      label: "Planer social media",
      title: "Plan miesiąca i szkice postów",
      text: "Posty, karuzele i rolki na zmianę na Instagram, LinkedIn i TikTok. Sprawdzasz, poprawiasz i zatwierdzasz.",
      href: "/planer",
      view: (
        <ul className="lp-shot lp-shot-plan">
          {PLAN.map((x) => (
            <li key={x.tytul}>
              <span className="lp-shot-day">{x.dzien}</span>
              <span className="lp-shape" data-format={x.format} aria-hidden="true" />
              <span className="lp-shot-post">
                <strong>{x.tytul}</strong>
                <span>
                  {x.kanal}, {x.nazwa.toLowerCase()}
                </span>
              </span>
            </li>
          ))}
        </ul>
      ),
    },
    {
      icon: "briefings",
      label: "Briefingi",
      title: "Przegląd poranka dla całego zespołu",
      text: "Przygotowuje się sam co rano. Wszyscy widzą ten sam.",
      href: "/briefings",
      view: (
        <dl className="lp-shot lp-shot-rows">
          <div>
            <dt>Pogoda</dt>
            <dd>Rzeszów na dziś</dd>
          </div>
          <div>
            <dt>Kursy</dt>
            <dd>EUR i USD według NBP</dd>
          </div>
          <div>
            <dt>Wiadomości</dt>
            <dd>Najnowsze z branży budowlanej, z linkami</dd>
          </div>
        </dl>
      ),
    },
    {
      icon: "missions",
      label: "Misje",
      title: "Zadania, które asystent robi od początku do końca",
      text: "Wpisujesz temat i wracasz po wynik. Przy każdej informacji z internetu jest źródło.",
      href: "/misje",
      view: (
        <dl className="lp-shot lp-shot-rows">
          <div>
            <dt>Raport</dt>
            <dd>Podsumowanie, fakty, wnioski i to, czego nie udało się ustalić</dd>
          </div>
          <div>
            <dt>Trzy firmy</dt>
            <dd>Tabela porównawcza według Twoich kryteriów i rekomendacja</dd>
          </div>
          <div>
            <dt>Spotkanie</dt>
            <dd>Porządek w notatkach po rozmowie</dd>
          </div>
        </dl>
      ),
    },
  ];

  function onKey(e: KeyboardEvent, i: number) {
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    const next = e.key === "Home" ? 0 : e.key === "End" ? screens.length - 1 : step ? (i + step + screens.length) % screens.length : null;
    if (next === null) return;
    e.preventDefault();
    setActive(next);
    tabs.current[next]?.focus();
  }

  return (
    <div className="lp-app">
      <div className="lp-app-tabs" role="tablist" aria-label="Narzędzia w aplikacji">
        {screens.map((s, i) => (
          <button
            key={s.href}
            ref={(el) => {
              tabs.current[i] = el;
            }}
            type="button"
            role="tab"
            id={`tour-tab-${i}`}
            aria-controls={`tour-${i}`}
            aria-selected={i === active}
            tabIndex={i === active ? 0 : -1}
            onClick={() => setActive(i)}
            onKeyDown={(e) => onKey(e, i)}
          >
            <NavIconSvg name={s.icon} />
            {s.label}
          </button>
        ))}
      </div>
      {screens.map((s, i) => (
        <div key={s.href} className="lp-app-panel" role="tabpanel" id={`tour-${i}`} aria-labelledby={`tour-tab-${i}`} hidden={i !== active}>
          <h2 className="lp-h3">{s.title}</h2>
          <p className="lp-app-text">{s.text}</p>
          <div className="lp-app-view">{s.view}</div>
          <a className="lp-app-open" href={links[s.href]}>
            Otwórz: {s.label}
          </a>
        </div>
      ))}
    </div>
  );
}
