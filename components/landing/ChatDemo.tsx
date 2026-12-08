"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type Props = { question: string; answer: string; source: string };

/** Tempo pisania (ms na znak) i pauzy między etapami. */
const QUESTION_MS = 26;
const ANSWER_MS = 13;
const START_DELAY = 700;
const THINK_MS = 1100;

type Phase = "idle" | "question" | "thinking" | "answer" | "done";

/**
 * Przykładowa rozmowa na stronie powitalnej, która „pisze się” na oczach odwiedzającego.
 * To zwykły tekst (bez modelu i bez bazy). Dostępność i stabilność:
 * - pełny tekst jest w dokumencie od początku (warstwa .lp-ghost trzyma wysokość, a czytniki
 *   ekranu dostają cały tekst z .visually-hidden) – animowana warstwa jest aria-hidden;
 * - bez JavaScriptu widać całą rozmowę; z JavaScriptem warstwa animowana jest ukryta
 *   do chwili startu (klasa „js” na <html> z app/layout.tsx), więc nic nie mignie;
 * - przy ograniczonych animacjach w systemie od razu cała rozmowa, bez pisania.
 */
export default function ChatDemo({ question, answer, source }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [phase, setPhase] = useState<Phase>("done");
  const [q, setQ] = useState(question.length);
  const [a, setA] = useState(answer.length);
  const timers = useRef<number[]>([]);

  const clear = () => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
  };
  const later = (fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, ms));
  };

  const play = useCallback(() => {
    clear();
    setQ(0);
    setA(0);
    setPhase("idle");
    const typeQuestion = (n: number) => {
      setPhase("question");
      setQ(n);
      if (n < question.length) later(() => typeQuestion(n + 1), QUESTION_MS);
      else later(think, 350);
    };
    const think = () => {
      setPhase("thinking");
      later(() => typeAnswer(1), THINK_MS);
    };
    const typeAnswer = (n: number) => {
      setPhase("answer");
      setA(n);
      if (n < answer.length) later(() => typeAnswer(n + 1), ANSWER_MS);
      else setPhase("done");
    };
    later(() => typeQuestion(1), START_DELAY);
  }, [question, answer]);

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced || !("IntersectionObserver" in window)) {
      setReady(true);
      return;
    }
    setQ(0);
    setA(0);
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

  const showAnswer = phase === "answer" || phase === "done";

  return (
    <div className="lp-demo" ref={rootRef} data-ready={ready ? "true" : undefined} data-phase={phase}>
      <div className="lp-demo-bar">
        <span className="lp-demo-tag">Przykład</span>
        <span className="lp-demo-title">Rozmowa z asystentem</span>
      </div>

      {/* Cała rozmowa dla czytników ekranu – animacja niżej jest tylko dla oczu. */}
      <div className="visually-hidden">
        <p>Pytanie: {question}</p>
        <p>
          Odpowiedź asystenta: {answer} {source}
        </p>
      </div>

      <div className="lp-demo-body" aria-hidden="true">
        <div className="lp-msg lp-msg-user">
          <span className="lp-ghost">{question}</span>
          <span className="lp-typed">
            {question.slice(0, q)}
            {phase === "question" && <span className="lp-caret" />}
          </span>
        </div>

        <div className="lp-msg lp-msg-bot">
          <span className="lp-msg-label">Asystent</span>
          <span className="lp-stack">
            <span className="lp-ghost">{answer}</span>
            <span className="lp-typed">
              {phase === "thinking" && (
                <span className="lp-thinking">
                  Sprawdzam katalog produktów
                  <span className="lp-dots">
                    <span />
                    <span />
                    <span />
                  </span>
                </span>
              )}
              {showAnswer && answer.slice(0, a)}
              {phase === "answer" && <span className="lp-caret" />}
            </span>
          </span>
          <span className={`lp-source${phase === "done" ? " is-on" : ""}`}>{source}</span>
        </div>
      </div>

      <div className="lp-demo-foot">
        <button
          type="button"
          className="lp-replay"
          onClick={play}
          disabled={phase !== "done"}
          aria-label="Odtwórz przykładową rozmowę jeszcze raz"
        >
          Odtwórz jeszcze raz
        </button>
      </div>
    </div>
  );
}
