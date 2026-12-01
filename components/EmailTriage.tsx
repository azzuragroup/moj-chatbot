"use client";

import { useMemo, useState } from "react";
import AppHeader from "./AppHeader";
import {
  MAX_EMAILS,
  SPAM_CATEGORY,
  SPAM_DRAFT,
  prioritySummary,
  sortCards,
  splitEmails,
  splitMarkers,
  type TriageCard,
  type TriageResponse,
  type TriageResult,
} from "@/lib/emailTriageCore";

const PRIORITY: Record<TriageResult["priorytet"], { label: string; className: string }> = {
  wysoki: { label: "Priorytet: wysoki", className: "triage-priority-high" },
  średni: { label: "Priorytet: średni", className: "triage-priority-medium" },
  niski: { label: "Priorytet: niski", className: "triage-priority-low" },
};

const PLACEHOLDER = `Od: Jan Kowalski <jan@firma.pl>
Temat: Wycena płyt BoardeX
Dzień dobry, proszę o wycenę 40 płyt BoardeX 12 mm z dostawą do Krakowa.
---
Od: Anna Nowak
Temat: Faktura za listopad
Dzień dobry, nie dostałam jeszcze faktury za ostatnie zamówienie.`;

function CopyDraft({ text }: { text: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch {
      setState("failed");
    }
    setTimeout(() => setState("idle"), 2500);
  }
  return (
    <button type="button" className="button-secondary inline-btn" onClick={copy}>
      {state === "copied" ? "Skopiowano ✓" : state === "failed" ? "Nie udało się – zaznacz tekst ręcznie" : "Kopiuj szkic"}
    </button>
  );
}

function ResultCard({ card }: { card: TriageCard }) {
  if (!card.ok) {
    return (
      <article className="card triage-card triage-card-error">
        <p className="triage-nr">Mail {card.nr}</p>
        <p className="triage-preview">{card.podglad}</p>
        <p role="alert" className="error triage-error">
          <strong>Nie udało się posortować tego maila.</strong> {card.blad}
        </p>
      </article>
    );
  }
  const { wynik } = card;
  const priority = PRIORITY[wynik.priorytet];
  return (
    <article className="card triage-card">
      <p className="triage-nr">Mail {card.nr}</p>
      <h3 className="triage-subject">{wynik.temat}</h3>
      <p className="triage-from">Od: {wynik.nadawca}</p>
      <div className="badges">
        <span className="badge">{wynik.kategoria}</span>
        <span className={`badge ${priority.className}`}>{priority.label}</span>
      </div>
      <p className="triage-reason">
        <strong>Uzasadnienie:</strong> {wynik.uzasadnienie}
      </p>
      {card.uwaga && <p className="warning">⚠️ {card.uwaga}</p>}
      {wynik.kategoria === SPAM_CATEGORY ? (
        <p className="triage-spam">🚫 {SPAM_DRAFT}</p>
      ) : (
      <>
      <p className="triage-label">
        <strong>Szkic odpowiedzi:</strong>
      </p>
      <div className="triage-draft">
        {splitMarkers(wynik.szkic).map((part, i) =>
          part.marker ? (
            <mark key={i} className="triage-marker">
              {part.text}
            </mark>
          ) : (
            part.text
          ),
        )}
      </div>
      {card.zrodla.map((title) => (
        <p key={title} className="triage-source">
          📎 Źródło: {title}
        </p>
      ))}
      {card.baza && <p className="warning">⚠️ {card.baza}</p>}
      <div className="triage-actions">
        <CopyDraft text={wynik.szkic} />
        <span className="triage-hint">To szkic – przeczytaj i popraw przed wysłaniem ze swojej poczty.</span>
      </div>
      </>
      )}
    </article>
  );
}

export default function EmailTriage() {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [cards, setCards] = useState<TriageCard[] | null>(null);
  const [error, setError] = useState("");

  const count = useMemo(() => splitEmails(text).length, [text]);
  const tooMany = count > MAX_EMAILS;
  const canSend = count > 0 && !tooMany && !busy;

  async function sort(e: React.FormEvent) {
    e.preventDefault();
    if (!canSend) return;
    setBusy(true);
    setCards(null);
    setError("");
    try {
      const res = await fetch("/api/email-triage", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tekst: text }),
      });
      if (res.status === 401) {
        setError("Sesja wygasła. Odśwież stronę i zaloguj się ponownie.");
        return;
      }
      if (!res.headers.get("content-type")?.includes("application/json")) {
        setError("Serwer nie odpowiedział poprawnie. Spróbuj ponownie za chwilę.");
        return;
      }
      const data = (await res.json()) as TriageResponse;
      if (data.ok) setCards(data.karty);
      else setError(data.message);
    } catch {
      setError("Nie udało się połączyć z serwerem. Sprawdź internet i spróbuj ponownie.");
    } finally {
      setBusy(false);
    }
  }

  const sorted = useMemo(() => (cards ? sortCards(cards) : null), [cards]);
  const summary = cards ? prioritySummary(cards) : null;

  return (
    <main className="page">
      <AppHeader />
      <h2 style={{ margin: "0 0 4px" }}>Sortowanie maili</h2>
      <p style={{ color: "var(--muted)", marginTop: 0 }}>
        Wklej maile od klientów i oddziel je linią z trzema myślnikami (---). Naraz najwyżej {MAX_EMAILS} maili.
        Agent przypisze kategorię i priorytet i przygotuje szkic odpowiedzi. Niczego nie wysyła.
      </p>

      <form onSubmit={sort} className="card triage-form">
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={PLACEHOLDER}
          aria-label="Maile do posortowania"
          aria-describedby="triage-count"
          rows={16}
          readOnly={busy}
        />
        <div className="triage-form-row">
          <span id="triage-count" className={tooMany ? "error" : "triage-hint"}>
            {tooMany
              ? `Maili: ${count}. Naraz można posortować najwyżej ${MAX_EMAILS} – podziel je na mniejsze porcje.`
              : `Maili do posortowania: ${count} / ${MAX_EMAILS}`}
          </span>
          <button type="submit" disabled={!canSend}>
            {busy ? "Agent sortuje…" : "Posortuj"}
          </button>
        </div>
      </form>

      <section aria-live="polite" className="triage-results">
        {busy && (
          <p role="status" className="triage-status">
            Agent sortuje… Każdy mail sprawdzam osobno, to może potrwać do minuty.
          </p>
        )}
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        {sorted && summary && (
          <>
            <div className="triage-summary" aria-label="Podsumowanie priorytetów">
              <span className="badge triage-priority-high">Wysoki: {summary.wysoki}</span>
              <span className="badge triage-priority-medium">Średni: {summary.średni}</span>
              <span className="badge triage-priority-low">Niski: {summary.niski}</span>
              {summary.nieudane > 0 && <span className="badge triage-failed">Nieudane: {summary.nieudane}</span>}
              <span className="triage-hint">Karty od najwyższego priorytetu.</span>
            </div>
            {sorted.map((card) => (
              <ResultCard key={card.nr} card={card} />
            ))}
          </>
        )}
      </section>
    </main>
  );
}
