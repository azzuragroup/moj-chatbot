"use client";

import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { avatarInitial } from "@/lib/userDisplay";
import { useCurrentUser } from "./CurrentUser";
import { isAuthPath, isNavActive, isStandalonePath, NAV_GROUPS, navItemFor } from "./nav";
import { CloseIcon, LogoutIcon, MenuIcon, NavIconSvg } from "./NavIcons";
import { AUTH_CHANNEL } from "./SessionGuard";
import SwiatloStrony from "./SwiatloStrony";
import ThemeToggle from "./ThemeToggle";

/** Czy bieżąca strona ma panel z menu (zalogowana osoba, poza logowaniem i rolką /rolka). */
export function useHasShell() {
  const user = useCurrentUser();
  const pathname = usePathname();
  return Boolean(user) && !isAuthPath(pathname) && !isStandalonePath(pathname);
}

/**
 * Wspólny układ wszystkich stron po zalogowaniu: menu po lewej (na telefonie wysuwane),
 * a w części głównej tytuł i opis strony z components/nav.ts. Strona logowania – bez menu.
 */
export default function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const hasShell = useHasShell();
  if (!hasShell) return <>{children}</>;

  const page = navItemFor(pathname);
  return (
    <div className="app-shell">
      <Sidebar pathname={pathname} />
      <div className="app-main">
        {page && (
          <header className="page-head">
            <h1>{page.title}</h1>
            <p>{page.description}</p>
            <SwiatloStrony key={page.href} icon={page.icon} />
          </header>
        )}
        {children}
      </div>
    </div>
  );
}

function Sidebar({ pathname }: { pathname: string | null }) {
  const user = useCurrentUser();
  const [open, setOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const navRef = useRef<HTMLElement>(null);

  const close = useCallback((returnFocus = false) => {
    setOpen(false);
    if (returnFocus) toggleRef.current?.focus();
  }, []);

  // Otwarte menu na telefonie: Escape zamyka, tło się nie przewija, fokus trafia do menu.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close(true);
    };
    document.addEventListener("keydown", onKey);
    document.body.classList.add("nav-open");
    navRef.current?.querySelector<HTMLElement>("[aria-current='page'], a")?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.classList.remove("nav-open");
    };
  }, [open, close]);

  async function logout() {
    setLeaving(true);
    try {
      await fetch("/api/logout", { method: "POST" });
    } catch {
      // Nawet bez odpowiedzi przechodzimy dalej – serwer i tak sprawdzi sesję.
    }
    // Inne karty tej aplikacji też czyszczą ekran.
    try {
      const channel = new BroadcastChannel(AUTH_CHANNEL);
      channel.postMessage("logout");
      channel.close();
    } catch {}
    // replace + pełne przeładowanie: znika cały stan strony (rozmowa, historia, profil),
    // a bieżąca strona nie zostaje w historii pod przyciskiem „Wstecz”.
    // Po wylogowaniu – strona powitalna (/ bez sesji pokazuje stronę powitalną, nie czat).
    window.location.replace("/");
  }

  return (
    <>
      {/* Telefon i wąski ekran: pasek z logo i przyciskiem menu. */}
      <div className="topbar">
        <a className="brand brand-compact" href="/">
          <Logo />
          <span className="brand-name">Azzura Group</span>
        </a>
        <button
          ref={toggleRef}
          type="button"
          className="topbar-toggle"
          aria-label="Otwórz menu"
          aria-expanded={open}
          aria-controls="app-sidebar"
          onClick={() => setOpen(true)}
        >
          <MenuIcon />
        </button>
      </div>

      <div className="sidebar-overlay" data-open={open} onClick={() => close(true)} aria-hidden="true" />

      <aside id="app-sidebar" className="sidebar" data-open={open} aria-label="Menu aplikacji">
        <div className="sidebar-top">
          <a className="brand" href="/">
            <Logo />
            <span>
              <span className="brand-name">Azzura Group</span>
              <span className="brand-sub">Asystent AI</span>
            </span>
          </a>
          <button type="button" className="sidebar-close" aria-label="Zamknij menu" onClick={() => close(true)}>
            <CloseIcon />
          </button>
        </div>

        <nav ref={navRef} className="sidebar-nav" aria-label="Sekcje">
          {NAV_GROUPS.map((group) => ({ ...group, items: group.items.filter((i) => !i.adminOnly || user?.isAdmin) }))
            .filter((group) => group.items.length > 0)
            .map((group) => (
            <div key={group.label} className="nav-group">
              <p className="nav-group-label" id={`nav-${group.label}`}>
                {group.label}
              </p>
              <ul aria-labelledby={`nav-${group.label}`}>
                {group.items.map((item) => (
                  <li key={item.href}>
                    <a
                      className="nav-link"
                      href={item.href}
                      aria-current={isNavActive(item, pathname) ? "page" : undefined}
                      onClick={() => close()}
                    >
                      <NavIconSvg name={item.icon} />
                      <span>{item.label}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>

        <div className="sidebar-footer">
          {user && (
            <div className="sidebar-user" title={user.email}>
              <Avatar url={user.avatarUrl} initial={avatarInitial(user.name, user.email)} />
              <span className="sidebar-user-text">
                <span className="sidebar-user-name">{user.name ?? user.email}</span>
                {user.name && <span className="sidebar-user-email">{user.email}</span>}
              </span>
            </div>
          )}
          {/* Motyw i „Wyloguj” w jednym rzędzie – niższa stopka, więcej miejsca na pozycje menu. */}
          <div className="sidebar-actions">
            <ThemeToggle />
            <button type="button" className="sidebar-logout" onClick={logout} disabled={leaving}>
              <LogoutIcon />
              {leaving ? "Wylogowuję…" : "Wyloguj"}
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}

function Logo() {
  return (
    <span className="brand-logo">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo-azzura.svg" alt="" />
    </span>
  );
}

/**
 * Zdjęcie z konta Google, a gdy go nie ma albo się nie wczyta – kółko z pierwszą literą imienia.
 * Zwykły img (bez optymalizacji Next.js); no-referrer – Google nie dostaje adresu strony.
 */
function Avatar({ url, initial }: { url: string | null; initial: string }) {
  const [failed, setFailed] = useState(false);
  if (!url || failed) {
    return (
      <span className="app-avatar app-avatar-initial" aria-hidden="true">
        {initial}
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className="app-avatar"
      src={url}
      alt=""
      width={32}
      height={32}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
}
