"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { TriageExampleMail } from "@/lib/product";

/** Pauzy między etapami (ms). */
const START_DELAY = 600;
const ARRIVE_MS = 520;
const THINK_MS = 1300;
const RATE_MS = 800;
const SORT_MS = 950;

type Phase = "idle" | "arrive" | "thinking" | "rated" | "sorted" | "done";

/** Ta sama kolejność co w aplikacji (lib/emailTriageCore.ts): wysoki, średni, niski. */
const RANK = { wysoki: 0, średni: 1, niski: 2 } as const;
const PILL = { wysoki: "lp-pill-high", średni: "lp-pill-mid", niski: "lp-pill-low" } as const;

type Props = { mails: readonly TriageExampleMail[]; reason: string };

/**
 * Przykład na górze strony powitalnej: zapytania wpadają do skrzynki jedno po drugim,
 * asystent nadaje im priorytet, a najpilniejsze przesuwa na początek listy.
 * To zwykły tekst (bez modelu i bez bazy). Dostępność i stabilność jak w dawnej przykładowej rozmowie:
 * - pełny opis jest w dokumencie od początku (.visually-hidden), animowana warstwa jest aria-hidden;
 * - bez JavaScriptu widać od razu posortowaną listę; z JavaScriptem lista jest ukryta do startu
 *   (klasa „js” na <html> z app/layout.tsx), więc nic nie mignie;
 * - wysokość się nie zmienia: wiersze mają tę samą wysokość, a miejsce na uzasadnienie jest zarezerwowane;
 * - przy ograniczonych animacjach w systemie od razu wynik, bez ruchu.
 */
export default function TriageDemo({ mails, reason }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [phase, setPhase] = useState<Phase>("done");
  const [shown, setShown] = useState(mails.length);
  const timers = useRef<number[]>([]);

  // Miejsce każdego maila po sortowaniu: od wysokiego do niskiego, przy równym – kolejność przyjścia.
  const order = useMemo(
    () =>
      mails
        .map((mail, index) => ({ mail, index }))
        .sort((a, b) => RANK[a.mail.priorytet] - RANK[b.mail.priorytet] || a.index - b.index),
    [mails],
  );
  const place = useMemo(() => new Map(order.map((o, pos) => [o.index, pos])), [order]);

  const clear = () => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
  };
  const later = (fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, ms));
  };

  const play = useCallback(() => {
    clear();
    setShown(0);
    setPhase("idle");
    const arrive = (n: number) => {
      setPhase("arrive");
      setShown(n);
      if (n < mails.length) later(() => arrive(n + 1), ARRIVE_MS);
      else later(think, ARRIVE_MS + 250);
    };
    const think = () => {
      setPhase("thinking");
      later(() => {
        setPhase("rated");
        later(() => {
          setPhase("sorted");
          later(() => setPhase("done"), SORT_MS);
        }, RATE_MS);
      }, THINK_MS);
    };
    later(() => arrive(1), START_DELAY);
  }, [mails.length]);

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced || !("IntersectionObserver" in window)) {
      setReady(true);
      return;
    }
    setShown(0);
    setPhase("idle");
    setReady(true);
    const el = rootRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          io.disconnect();
          play();
        }
      },
      { threshold: 0.35 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      clear();
    };
  }, [play]);

  return (
    <div className="lp-demo lp-tdemo" ref={rootRef} data-ready={ready ? "true" : undefined} data-phase={phase}>
      <div className="lp-demo-bar">
        <span className="lp-demo-tag">Przykład</span>
        <span className="lp-demo-title">Zapytania z jednego poranka</span>
      </div>

      {/* Cały przykład dla czytników ekranu – animacja niżej jest tylko dla oczu. */}
      <div className="visually-hidden">
        <p>Zapytania w kolejności przyjścia: {mails.map((m) => `${m.nadawca} – ${m.temat}`).join("; ")}.</p>
        <p>
          Po ocenie pilności:{" "}
          {order.map(({ mail }, pos) => `${pos + 1}. ${mail.nadawca} – ${mail.temat}, priorytet ${mail.priorytet}`).join("; ")}.
        </p>
        <p>
          Uzasadnienie: {reason} Szkic odpowiedzi czeka na sprawdzenie.
        </p>
      </div>

      <div className="lp-demo-body lp-tdemo-body" aria-hidden="true">
        <p className="lp-tdemo-status">
          <span className="lp-tdemo-state" data-for="in">
            Nowe zapytania w skrzynce
          </span>
          <span className="lp-tdemo-state lp-thinking" data-for="think">
            Oceniam pilność
            <span className="lp-dots">
              <span />
              <span />
              <span />
            </span>
          </span>
          <span className="lp-tdemo-state" data-for="out">
            Od najpilniejszego
          </span>
        </p>

        <ol className="lp-tdemo-list">
          {mails.map((m, i) => {
            const pos = place.get(i) ?? i;
            return (
              <li
                key={m.temat}
                className={`lp-trow${i < shown ? " is-in" : ""}${pos === 0 ? " is-top" : ""}`}
                style={{ ["--shift" as string]: pos - i } as CSSProperties}
              >
                <span className="lp-trow-text">
                  <span className="lp-trow-from">{m.nadawca}</span>
                  <span className="lp-trow-subject">{m.temat}</span>
                </span>
                <span className={`lp-pill ${PILL[m.priorytet]}`}>{m.priorytet}</span>
              </li>
            );
          })}
        </ol>

        <div className="lp-tdemo-after">
          <p className="lp-tdemo-reason">
            <strong>Uzasadnienie:</strong> {reason}
          </p>
          <span className="lp-tdemo-draft">Szkic odpowiedzi czeka na sprawdzenie</span>
        </div>
      </div>

      <div className="lp-demo-foot">
        <button
          type="button"
          className="lp-replay"
          onClick={play}
          disabled={phase !== "done"}
          aria-label="Odtwórz przykład sortowania zapytań jeszcze raz"
        >
          Odtwórz jeszcze raz
        </button>
      </div>
    </div>
  );
}
