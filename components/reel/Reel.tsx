"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { NavIconSvg } from "@/components/NavIcons";
import { PRODUCT_NAME } from "@/lib/product";
import { REEL_SCENES, REEL_SECONDS, SCENE_EXIT, SKILL_STARTS, cssSeconds } from "@/lib/reelCore";

/**
 * Rolka 15 s (adres /rolka). Ruch robi sam CSS (app/globals.css, sekcja „Rolka”): każdy element
 * ma swój moment wejścia (--at), a plansza moment zejścia (--off). Plan czasowy: lib/reelCore.ts.
 * Kliknięcie albo klawisz R: nowy klucz ramki → React rysuje ją od nowa → animacja od zera.
 * Bez danych osoby, bez modelu i bez dźwięku.
 */

const [PROBLEM, SKILLS, BRAND] = REEL_SCENES;

const SKILL_ITEMS = [
  {
    icon: "chat" as const,
    title: "Odpowiedzi o produktach",
    text: "Z katalogu Azzura, z linkiem do strony produktu.",
  },
  {
    icon: "triage" as const,
    title: "Zapytania według pilności",
    text: "Pilne maile od klientów na początku listy.",
  },
  {
    icon: "briefings" as const,
    title: "Poranny przegląd rynku",
    text: "Pogoda, kursy EUR i USD, wiadomości z branży.",
  },
];

/** Zmienne CSS z czasem: --at (wejście), --off (zejście planszy), --dim (przygaszenie). */
function at(seconds: number, extra: Record<string, number> = {}): CSSProperties {
  const style: Record<string, string> = { "--at": cssSeconds(seconds) };
  for (const [name, value] of Object.entries(extra)) style[`--${name}`] = cssSeconds(value);
  return style as CSSProperties;
}

function sceneStyle(scene: { start: number; end: number }, last: boolean): CSSProperties {
  return at(scene.start, last ? {} : { off: scene.end - SCENE_EXIT });
}

/**
 * Adres zawsze w jednej linijce: CSS zmniejsza napis według liczby znaków (--chars).
 * Dopiero dłuższy adres, który przy najmniejszym napisie by się nie zmieścił, może się złamać.
 */
const ADDRESS_ONE_LINE_MAX = 40;

/** Długość całości (--total) i zejścia planszy (--exit) – te same liczby co w lib/reelCore.ts. */
const FRAME_STYLE = { "--total": cssSeconds(REEL_SECONDS), "--exit": cssSeconds(SCENE_EXIT) } as CSSProperties;

export default function Reel({ address }: { address: string | null }) {
  const [run, setRun] = useState(0);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "r" && event.key !== "R") return;
      // Ctrl/Cmd+R to odświeżenie strony w przeglądarce – zostawiamy je przeglądarce.
      if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
      event.preventDefault();
      setRun((n) => n + 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="rl" onClick={() => setRun((n) => n + 1)}>
      <div className="rl-frame" key={run} style={FRAME_STYLE}>
        <div className="rl-depth" aria-hidden="true">
          <svg className="rl-grid" width="100%" height="100%">
            <defs>
              <pattern id="rl-grid-pattern" width="44" height="44" patternUnits="userSpaceOnUse">
                <path d="M44 0H0V44" fill="none" stroke="currentColor" strokeWidth="1" />
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill="url(#rl-grid-pattern)" />
          </svg>
          <span className="rl-orb rl-orb-1" />
          <span className="rl-orb rl-orb-2" />
          <span className="rl-orb rl-orb-3" />
        </div>

        {/* 0–3 s: problem odbiorcy jednym zdaniem */}
        <section className="rl-scene rl-scene-problem" style={sceneStyle(PROBLEM, false)} aria-label="Problem">
          <p className="rl-kicker rl-in" style={at(PROBLEM.start + 0.1)}>
            Handlowcy i doradcy techniczni
          </p>
          <h1 className="rl-problem">
            <span className="rl-in" style={at(PROBLEM.start + 0.25)}>
              Zapytania ofertowe giną w skrzynce,
            </span>{" "}
            <span className="rl-in rl-accent" style={at(PROBLEM.start + 0.55)}>
              a pilne czekają razem z resztą.
            </span>
          </h1>
        </section>

        {/* 3–10 s: trzy rzeczy, które agent potrafi, jedna po drugiej */}
        <section className="rl-scene rl-scene-skills" style={sceneStyle(SKILLS, false)} aria-label="Co potrafi asystent">
          <p className="rl-kicker rl-in" style={at(SKILLS.start)}>
            Co potrafi asystent
          </p>
          <ol className="rl-skills">
            {SKILL_ITEMS.map((s, i) => (
              <li
                key={s.title}
                className={`rl-skill rl-in-side${i < SKILL_ITEMS.length - 1 ? " rl-dims" : ""}`}
                style={at(SKILL_STARTS[i], { dim: SKILL_STARTS[i + 1] ?? SKILLS.end })}
              >
                <span className="rl-skill-icon">
                  <NavIconSvg name={s.icon} />
                </span>
                <span className="rl-skill-body">
                  <span className="rl-skill-title">{s.title}</span>
                  <span className="rl-skill-text">{s.text}</span>
                </span>
              </li>
            ))}
          </ol>
        </section>

        {/* 10–15 s: nazwa, hasło ze strony powitalnej i adres aplikacji – zostaje do końca */}
        <section className="rl-scene rl-scene-brand" style={sceneStyle(BRAND, true)} aria-label={PRODUCT_NAME}>
          <span className="rl-logo rl-in-scale" style={at(BRAND.start + 0.1)}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo-azzura.svg" alt="" width={64} height={64} />
          </span>
          <p className="rl-name rl-in" style={at(BRAND.start + 0.3)}>
            {PRODUCT_NAME}
          </p>
          <p className="rl-slogan">
            <span className="rl-in" style={at(BRAND.start + 0.7)}>
              Najpierw pilne zapytania.
            </span>{" "}
            <span className="rl-in rl-accent" style={at(BRAND.start + 1.05)}>
              Potem cała reszta.
            </span>
          </p>
          {address && (
            <p
              className={`rl-address rl-in${address.length > ADDRESS_ONE_LINE_MAX ? " rl-address-wrap" : ""}`}
              style={{ ...at(BRAND.start + 1.7), ["--chars" as string]: address.length }}
            >
              {address}
            </p>
          )}
        </section>
      </div>

      <button type="button" className="rl-replay">
        Kliknij albo naciśnij R, żeby obejrzeć od początku
      </button>
    </div>
  );
}
