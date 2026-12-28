"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

type Results = ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>;
type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: { results: Results }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};
type RecognitionClass = new () => Recognition;

const recognitionClass = () => {
  const w = window as unknown as { SpeechRecognition?: RecognitionClass; webkitSpeechRecognition?: RecognitionClass };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};

const ERRORS: Record<string, string> = {
  "not-allowed": "To okno nie ma zgody na mikrofon. Otwórz tę stronę w Chrome albo Safari, kliknij „Powiedz” i wybierz „Zezwól”.",
  "audio-capture": "Nie widzę mikrofonu. Sprawdź, czy jest podłączony.",
  "no-speech": "Nic nie usłyszałam. Spróbuj jeszcze raz.",
};

/**
 * Mówienie zamiast pisania. Mowę zamienia na tekst sama przeglądarka (Chrome i Edge wysyłają nagranie
 * do swojej usługi, Safari do Apple). Do aplikacji trafia tylko tekst i nic nie wysyła się samo.
 */
export default function DictateButton({ value, onText, disabled, label }: { value: string; onText: (text: string) => void; disabled?: boolean; label: string }) {
  const supported = useSyncExternalStore(
    () => () => {},
    () => Boolean(recognitionClass()),
    () => false,
  );
  const [on, setOn] = useState(false);
  const [error, setError] = useState("");
  const ref = useRef<Recognition | null>(null);
  const write = useRef(onText);
  useEffect(() => {
    write.current = onText;
  });
  useEffect(() => () => ref.current?.abort(), []);

  if (!supported) return null;

  function toggle() {
    if (on) return ref.current?.stop();
    const Recognition = recognitionClass();
    if (!Recognition) return;
    const r = new Recognition();
    // Dyktowany tekst dopisujemy do tego, co już jest w polu.
    const before = value.trim() ? `${value.trimEnd()} ` : "";
    r.lang = "pl-PL";
    r.continuous = true;
    r.interimResults = true;
    r.onresult = (e) => {
      const said = Array.from(e.results, (x) => x[0].transcript.trim()).filter(Boolean).join(" ");
      write.current(before + said);
    };
    r.onerror = (e) => {
      if (e.error !== "aborted") setError(ERRORS[e.error] ?? "Mówienie nie działa w tej przeglądarce. Otwórz Planer w Chrome albo Safari.");
    };
    r.onend = () => setOn(false);
    ref.current = r;
    setError("");
    try {
      r.start();
      setOn(true);
    } catch {
      setError("Nie udało się włączyć mikrofonu. Spróbuj ponownie.");
    }
  }

  return (
    <span className="dictate">
      <button type="button" className="button-secondary inline-btn" aria-pressed={on} aria-label={on ? `Zakończ mówienie: ${label}` : `Powiedz: ${label}`} disabled={disabled && !on} onClick={toggle}>
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <rect x="9" y="3" width="6" height="11" rx="3" />
          <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
        </svg>
        {on ? "Słucham, kliknij aby zakończyć" : "Powiedz"}
      </button>
      {error && (
        <span role="alert" className="content-post-hint">
          {error}
        </span>
      )}
    </span>
  );
}
