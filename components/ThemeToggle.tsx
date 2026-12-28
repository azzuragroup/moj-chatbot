"use client";

import { useEffect, useState } from "react";

type Theme = "light" | "dark";

const STORAGE_KEY = "motyw";

/** Motyw widoczny teraz: zapisany wybór (data-theme) albo ustawienie systemu. */
function currentTheme(): Theme {
  const saved = document.documentElement.dataset.theme;
  if (saved === "light" || saved === "dark") return saved;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

/**
 * Przełącznik motywu jasny/ciemny – ten sam na każdej stronie. Wybór zostaje w przeglądarce
 * (localStorage „motyw”), a skrypt w app/layout.tsx ustawia go przed narysowaniem strony,
 * więc nic nie miga. Bez zapisanego wyboru ten skrypt włącza motyw ciemny (główny wygląd).
 * compact: sama ikona (pasek strony powitalnej, telefon); podpis zostaje dla czytników ekranu.
 */
export default function ThemeToggle({ compact = false }: { compact?: boolean }) {
  // null do czasu załadowania w przeglądarce (serwer nie zna wyboru).
  const [theme, setTheme] = useState<Theme | null>(null);

  useEffect(() => {
    setTheme(currentTheme());
    // Zmiana ustawienia systemu, gdy nie ma zapisanego wyboru.
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => setTheme(currentTheme());
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  function toggle() {
    const next: Theme = currentTheme() === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Brak dostępu do pamięci przeglądarki: motyw działa do odświeżenia strony.
    }
    setTheme(next);
  }

  const label = theme === "dark" ? "Włącz jasny motyw" : "Włącz ciemny motyw";
  return (
    <button
      type="button"
      className={`theme-toggle${compact ? " theme-toggle-compact" : ""}`}
      onClick={toggle}
      aria-label={label}
      title={label}
    >
      {theme === "dark" ? <SunIcon /> : <MoonIcon />}
      {!compact && <span>{theme === "dark" ? "Jasny" : "Ciemny"}</span>}
    </button>
  );
}

function MoonIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function SunIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="4" stroke="currentColor" strokeWidth="1.8" />
      <path
        d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}
