"use client";

import { useId, useState } from "react";
import { MAX_REPORT } from "@/lib/reportsCore";
import { plainText } from "./plainText";

/** Pod odpowiedzią asystenta: „Kopiuj” i „Zgłoś błąd”. Zgłoszenie zawiera tylko to, co osoba sama wpisze. */
export default function AnswerActions({ text }: { text: string }) {
  const id = useId();
  const [copy, setCopy] = useState<"idle" | "copied" | "failed">("idle");
  const [open, setOpen] = useState(false);
  const [opis, setOpis] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState("");

  async function copyAnswer() {
    try {
      await navigator.clipboard.writeText(plainText(text));
      setCopy("copied");
    } catch {
      setCopy("failed");
    }
    setTimeout(() => setCopy("idle"), 2500);
  }

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (state === "sending") return;
    if (!opis.trim()) return setError("Napisz krótko, co się nie zgadza.");
    setState("sending");
    setError("");
    try {
      const res = await fetch("/api/zgloszenia", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ opis }),
      });
      const data = await res.json().catch(() => null);
      if (!data?.ok) throw new Error(res.status === 401 ? "Sesja wygasła. Odśwież stronę i zaloguj się." : data?.message);
      setState("sent");
      setOpen(false);
      setOpis("");
    } catch (err) {
      setState("idle");
      setError((err instanceof Error && !(err instanceof TypeError) && err.message) || "Nie udało się wysłać zgłoszenia. Spróbuj ponownie.");
    }
  }

  return (
    <div className="answer-actions">
      <div className="answer-buttons">
        <button type="button" className="button-secondary inline-btn" onClick={copyAnswer}>
          {copy === "copied" ? "Skopiowano ✓" : copy === "failed" ? "Nie udało się – zaznacz tekst ręcznie" : "Kopiuj"}
        </button>
        {state === "sent" ? (
          <span className="note" role="status">
            Dziękujemy, zgłoszenie zapisane.
          </span>
        ) : (
          <button type="button" className="button-secondary inline-btn" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
            Zgłoś błąd
          </button>
        )}
      </div>
      {open && (
        <form id={id} className="answer-report" onSubmit={send}>
          <label htmlFor={`${id}-opis`}>Co się nie zgadza?</label>
          <textarea
            id={`${id}-opis`}
            rows={3}
            maxLength={MAX_REPORT}
            value={opis}
            onChange={(e) => setOpis(e.target.value)}
            placeholder="np. Asystent podał zły rozstaw wkrętów dla BoardeX."
            disabled={state === "sending"}
          />
          <p className="note">Administrator zobaczy ten opis i Twój e-mail. Rozmowa zostaje prywatna.</p>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <button type="submit" className="inline-btn" disabled={state === "sending"}>
            {state === "sending" ? "Wysyłam…" : "Wyślij zgłoszenie"}
          </button>
        </form>
      )}
    </div>
  );
}
