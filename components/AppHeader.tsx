"use client";

import { useHasShell } from "./AppShell";
import ThemeToggle from "./ThemeToggle";

/**
 * Nagłówek strony bez menu (logowanie): logo, nazwa i wybór motywu.
 * Po zalogowaniu menu, tytuł strony i konto pokazuje wspólny układ (components/AppShell.tsx),
 * więc tu nic się nie rysuje.
 */
export default function AppHeader() {
  const hasShell = useHasShell();
  if (hasShell) return null;

  return (
    <header className="app-header">
      <div className="app-brand">
        <span className="app-icon">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-azzura.svg" alt="Azzura Group" />
        </span>
        <div>
          <p className="kicker">Azzura Group · asystent AI</p>
          <h1>Asystent AI Azzura Group</h1>
          <p className="app-subtitle">Dla handlowców i doradców technicznych Azzura Group</p>
        </div>
      </div>
      <div className="app-controls">
        <ThemeToggle />
      </div>
    </header>
  );
}
