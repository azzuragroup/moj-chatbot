"use client";

import { useCallback, useEffect, useState } from "react";
import AppHeader from "./AppHeader";
import type { MissionResponse, MissionRun, PublicMission } from "@/lib/missionsCore";
import { formatMissionDate, missionToText } from "@/lib/missionText";

type Result = Extract<MissionResponse, { ok: true }>;

/** Tylko adresy http/https stają się linkami (serwer i tak przepuszcza wyłącznie takie). */
function safeHref(url: string): string | null {
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:" ? u.href : null;
  } catch {
    return null;
  }
}

function CopyAsText({ text }: { text: string }) {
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
      {state === "copied" ? "Skopiowano ✓" : state === "failed" ? "Nie udało się – zaznacz tekst ręcznie" : "Kopiuj jako tekst"}
    </button>
  );
}

function Report({ result, nazwa }: { result: Result; nazwa: string }) {
  return (
    <section className="card mission-result" aria-label="Wynik misji">
      {result.sekcje.map((s) => (
        <div key={s.tytul} className="mission-section">
          <h3>{s.tytul}</h3>
          {s.tekst && (s.ostrzezenie ? <p className="warning mission-missing">⚠️ {s.tekst}</p> : <p>{s.tekst}</p>)}
          {s.punkty && (
            <ul>
              {s.punkty.map((p, i) => (
                <li key={i}>{p}</li>
              ))}
            </ul>
          )}
          {s.tabela && (
            <div className="mission-table-wrap">
              <table className="mission-table">
                <thead>
                  <tr>
                    <th scope="col">{s.tabela.naglowek}</th>
                    {s.tabela.kolumny.map((k) => (
                      <th key={k} scope="col">
                        {k}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {s.tabela.wiersze.map((w, wi) => (
                    <tr key={`${wi}-${w.nazwa}`}>
                      <th scope="row">{w.nazwa}</th>
                      {w.komorki.map((c, i) => (
                        <td key={i} className={c === "brak danych" ? "mission-no-data" : undefined}>
                          {c}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ))}
      {/* Misja bez wyszukiwania (np. notatki) nie ma źródeł – nie pokazujemy pustej sekcji. */}
      {(result.bezZrodel || result.zrodla.length > 0) && (
      <div className="mission-section">
        <h3>Źródła</h3>
        {result.bezZrodel ? (
          <p className="warning">⚠️ {result.bezZrodel}</p>
        ) : (
          <ul className="mission-sources">
            {result.zrodla.map((z, i) => {
              const href = z.url ? safeHref(z.url) : null;
              const host = z.url ? new URL(z.url).hostname : "";
              return (
                <li key={`${i}-${z.url ?? z.tytul}`}>
                  <span className="mission-source-nr">[{i + 1}]</span>{" "}
                  {href ? (
                    <a href={href} target="_blank" rel="noopener noreferrer">
                      {z.tytul}
                    </a>
                  ) : (
                    z.tytul
                  )}
                  {z.rodzaj && <span className={`badge mission-kind mission-kind-${z.rodzaj.replace(" ", "-")}`}>{z.rodzaj}</span>}
                  {host && (
                    <span className="mission-host">
                      {" "}
                      – {host === "vertexaisearch.cloud.google.com" ? "link przez wyszukiwarkę Google" : host}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
      )}
      <div className="triage-actions">
        <CopyAsText text={missionToText(result, nazwa)} />
        <span className="triage-hint">
          Wykonano: <time dateTime={result.wykonano}>{formatMissionDate(result.wykonano)}</time>. Wynik przygotował agent –
          {result.zrodla.length > 0 ? " sprawdź źródła, zanim go wykorzystasz." : " przeczytaj go, zanim go wykorzystasz."}
        </span>
      </div>
    </section>
  );
}

/** Pięć ostatnich wykonań misji z zapisem; kliknięcie otwiera zapisany wynik. */
function RecentRuns({ runs, error, openId, onOpen }: { runs: MissionRun[] | null; error: string; openId: number | null; onOpen: (run: MissionRun) => void }) {
  return (
    <section className="card mission-runs" aria-label="Ostatnie wykonania">
      <h3>Ostatnie wykonania</h3>
      {error ? (
        <p className="error">{error}</p>
      ) : runs === null ? (
        <p className="loading-state" role="status">
          <span className="spinner" aria-hidden="true" />
          Wczytuję ostatnie wykonania…
        </p>
      ) : runs.length === 0 ? (
        <p className="triage-hint">Nie ma jeszcze zapisanych wykonań tej misji. Po uruchomieniu misji wynik zapisze się tutaj.</p>
      ) : (
        <ul>
          {runs.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                className={`mission-run${openId === r.id ? " mission-run-open" : ""}`}
                onClick={() => onOpen(r)}
                disabled={!r.wynik}
                aria-current={openId === r.id ? "true" : undefined}
              >
                <time dateTime={r.data}>{formatMissionDate(r.data)}</time>
                <span>{r.wynik ? r.podglad || "(bez opisu)" : "nie da się odczytać tego wyniku"}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function Missions({ missions }: { missions: PublicMission[] }) {
  const [selectedId, setSelectedId] = useState(missions[0]?.id ?? "");
  const [values, setValues] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [runs, setRuns] = useState<MissionRun[] | null>(null);
  const [runsError, setRunsError] = useState("");
  const [openRunId, setOpenRunId] = useState<number | null>(null);
  const [saveInfo, setSaveInfo] = useState<"" | "zapisano" | "blad">("");
  const mission = missions.find((m) => m.id === selectedId) ?? null;

  const loadRuns = useCallback(async (id: string) => {
    setRunsError("");
    try {
      const res = await fetch(`/api/misje?misja=${encodeURIComponent(id)}`, { cache: "no-store" });
      const data = res.headers.get("content-type")?.includes("application/json") ? await res.json() : null;
      if (res.ok && data?.ok) setRuns(data.wykonania as MissionRun[]);
      else setRunsError(res.status === 401 ? "Sesja wygasła. Odśwież stronę i zaloguj się ponownie." : (data?.message ?? "Nie udało się wczytać ostatnich wykonań."));
    } catch {
      setRunsError("Nie udało się wczytać ostatnich wykonań.");
    }
  }, []);

  useEffect(() => {
    setRuns(null);
    if (mission?.zapisuj) void loadRuns(mission.id);
  }, [mission?.id, mission?.zapisuj, loadRuns]);
  const filled = mission ? mission.pola.every((f) => (values[f.name] ?? "").trim().length > 0) : false;

  function choose(id: string) {
    if (busy) return;
    setSelectedId(id);
    setValues({});
    setError("");
    setResult(null);
    setOpenRunId(null);
    setSaveInfo("");
  }

  function openRun(r: MissionRun) {
    if (!r.wynik || busy) return;
    setError("");
    setSaveInfo("");
    setOpenRunId(r.id);
    setResult(r.wynik);
  }

  async function run(e: React.FormEvent) {
    e.preventDefault();
    if (!mission || !filled || busy) return;
    setBusy(true);
    setError("");
    setResult(null);
    setOpenRunId(null);
    setSaveInfo("");
    try {
      const res = await fetch("/api/misje", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ misja: mission.id, pola: values }),
      });
      if (res.status === 401) {
        setError("Sesja wygasła. Odśwież stronę i zaloguj się ponownie.");
        return;
      }
      if (!res.headers.get("content-type")?.includes("application/json")) {
        setError(res.status === 504 ? "Misja trwała za długo i została przerwana. Spróbuj ponownie." : "Serwer nie odpowiedział poprawnie. Spróbuj ponownie za chwilę.");
        return;
      }
      const data = (await res.json()) as MissionResponse;
      if (data.ok) {
        setResult(data);
        if (mission.zapisuj) {
          setSaveInfo(data.zapisano ? "zapisano" : "blad");
          void loadRuns(mission.id);
        }
      } else setError(data.message);
    } catch {
      setError("Nie udało się połączyć z serwerem. Sprawdź internet i spróbuj ponownie.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="page">
      <AppHeader />
      <p style={{ color: "var(--muted)", marginTop: 0 }}>
        Wybierz misję, wpisz dane i uruchom. Agent pracuje sam (wyszukuje, porządkuje, pisze). Wynik to tekst do
        przeczytania. Wyniki misji „Notatki ze spotkania” zapisują się w „Ostatnich wykonaniach”, a agent niczego nie
        wysyła.
      </p>

      <div className="mission-list" role="radiogroup" aria-label="Misje">
        {missions.map((m) => (
          <div key={m.id} className={`card mission-card${m.id === selectedId ? " mission-option-active" : ""}`}>
            <button
              type="button"
              role="radio"
              aria-checked={m.id === selectedId}
              className="mission-option"
              onClick={() => choose(m.id)}
              disabled={busy}
            >
              <strong>{m.nazwa}</strong>
              <span>{m.opis}</span>
            </button>
            {m.szczegoly && (
              <details className="mission-details">
                <summary>Jak działa ta misja</summary>
                <dl>
                  <dt>Cel</dt>
                  <dd>{m.szczegoly.cel}</dd>
                  <dt>Narzędzia</dt>
                  <dd>{m.szczegoly.narzedzia}</dd>
                  <dt>Wynik</dt>
                  <dd>{m.szczegoly.wynik}</dd>
                  <dt>Co sprawdzić przed użyciem wyniku</dt>
                  <dd>{m.szczegoly.sprawdz}</dd>
                </dl>
              </details>
            )}
          </div>
        ))}
      </div>

      {mission && (
        <form onSubmit={run} className="card triage-form">
          {mission.pola.map((f) => (
            <label key={f.name} className="mission-field">
              <span>{f.label}</span>
              {f.wiersze && f.wiersze > 1 ? (
                <textarea
                  value={values[f.name] ?? ""}
                  onChange={(e) => setValues((v) => ({ ...v, [f.name]: e.target.value }))}
                  maxLength={f.maxLength}
                  placeholder={f.placeholder}
                  rows={f.wiersze}
                  readOnly={busy}
                />
              ) : (
                <input
                  type="text"
                  value={values[f.name] ?? ""}
                  onChange={(e) => setValues((v) => ({ ...v, [f.name]: e.target.value }))}
                  maxLength={f.maxLength}
                  placeholder={f.placeholder}
                  readOnly={busy}
                />
              )}
              <span className="triage-hint">
                {(values[f.name] ?? "").length} / {f.maxLength} znaków
              </span>
            </label>
          ))}
          <div className="triage-form-row">
            <span className="triage-hint">Misja może trwać do minuty.</span>
            <button type="submit" disabled={!filled || busy}>
              {busy ? "Agent pracuje…" : mission.przycisk}
            </button>
          </div>
        </form>
      )}

      <section aria-live="polite" className="triage-results">
        {busy && (
          <p role="status" className="triage-status">
            Agent pracuje… {mission?.zapisuj || !mission ? "Porządkuje dane." : "Wyszukuje informacje i układa wynik."} To może potrwać do minuty.
          </p>
        )}
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        {openRunId !== null && result && (
          <p className="triage-hint">Zapisany wynik z {formatMissionDate(result.wykonano)}.</p>
        )}
        {saveInfo === "zapisano" && <p className="triage-hint">✓ Wynik zapisany w ostatnich wykonaniach.</p>}
        {saveInfo === "blad" && <p className="warning">⚠️ Wynik jest gotowy, ale nie udało się go zapisać w historii.</p>}
        {result && <Report result={result} nazwa={missions.find((m) => m.id === result.misja)?.nazwa ?? ""} />}
      </section>

      {mission?.zapisuj && <RecentRuns runs={runs} error={runsError} openId={openRunId} onOpen={openRun} />}
    </main>
  );
}
