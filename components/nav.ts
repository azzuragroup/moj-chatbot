/**
 * Menu aplikacji w jednym miejscu: grupy, pozycje, ikony oraz tytuł i opis każdej strony
 * (nagłówek strony bierze je stąd). Nowa strona = nowa pozycja tutaj.
 */
export type NavIcon =
  | "chat"
  | "history"
  | "knowledge"
  | "analyze"
  | "triage"
  | "compare"
  | "missions"
  | "briefings"
  | "travel"
  | "planner"
  | "articles"
  | "profile"
  | "security"
  | "panel";

/** adminOnly – link widzi tylko administrator (ADMIN_EMAILS). Prawdziwa kontrola dostępu jest na serwerze. */
export type NavItem = {
  href: string;
  label: string;
  icon: NavIcon;
  title: string;
  description: string;
  adminOnly?: boolean;
  /** Pozycja aktywna także na podstronach z tym początkiem adresu (np. cały panel /admin). */
  activePrefix?: string;
};
export type NavGroup = { label: string; items: NavItem[] };

export const NAV_GROUPS: NavGroup[] = [
  {
    label: "Rozmowa",
    items: [
      { href: "/", label: "Czat", icon: "chat", title: "Czat", description: "Zapytaj o produkt Azzura, np. o klasę reakcji na ogień albo zastosowania. Odpowiedź dostaniesz z linkiem do strony produktu." },
      { href: "/history", label: "Historia", icon: "history", title: "Historia rozmów", description: "Najnowsze rozmowy są na górze – kliknij rozmowę, żeby do niej wrócić." },
      { href: "/upload", label: "Baza wiedzy", icon: "knowledge", title: "Baza wiedzy", description: "Dokumenty, z których asystent korzysta, gdy odpowiada na pytania: wspólne dla firmy i Twoje własne." },
    ],
  },
  {
    label: "Analiza",
    items: [
      { href: "/analiza", label: "Analiza wiadomości", icon: "analyze", title: "Analiza wiadomości", description: "Wklej wiadomość klienta, a asystent przygotuje szkic odpowiedzi." },
      { href: "/email-triage", label: "Sortowanie maili", icon: "triage", title: "Sortowanie maili", description: "Wklej zapytania z ostatnich dni. Asystent oceni pilność każdego, podpowie kolejny krok i przygotuje szkic odpowiedzi." },
      { href: "/porownanie", label: "Porównanie", icon: "compare", title: "Porównanie odpowiedzi", description: "Ta sama zagadka rozwiązana bez rozumowania i z rozumowaniem krok po kroku." },
    ],
  },
  {
    label: "Agent",
    items: [
      { href: "/misje", label: "Misje", icon: "missions", title: "Misje agenta", description: "Agent sam wykonuje zadanie od początku do końca, a wynik zostawia do przeczytania." },
      { href: "/briefings", label: "Briefingi", icon: "briefings", title: "Briefingi", description: "Poranny przegląd: pogoda w Rzeszowie, kursy EUR i USD oraz wiadomości z branży budowlanej. Wspólny dla całego zespołu." },
    ],
  },
  {
    label: "Narzędzia",
    items: [
      { href: "/dashboard", label: "Asystent podróży", icon: "travel", title: "Asystent podróży", description: "Pogoda, waluta, święta i czas na miejscu przed wyjazdem służbowym." },
      { href: "/planer", label: "Planer social media", icon: "planner", title: "Planer social media", description: "Plan i szkice na Instagram, LinkedIn i TikTok z produktami Azzura Group." },
      { href: "/artykuly", label: "Artykuły SEO", icon: "articles", title: "Artykuły SEO", description: "Co miesiąc 10 propozycji tematów. Zatwierdzasz 4, a asystent pisze artykuły ze zdjęciami i schematami. Sprawdzony tekst jednym kliknięciem wrzucasz na stronę." },
    ],
  },
  {
    label: "Konto",
    items: [
      { href: "/profile", label: "Profil", icon: "profile", title: "Profil", description: "To, co asystent o Tobie pamięta – możesz to poprawić albo usunąć." },
      { href: "/admin/dashboard", label: "Panel", icon: "panel", title: "Panel administratora", description: "Użytkownicy, rozmowy, tokeny i koszty.", adminOnly: true, activePrefix: "/admin/" },
    ],
  },
];

const ALL_ITEMS = NAV_GROUPS.flatMap((g) => g.items);

/** Podstrony panelu bez własnej pozycji w menu – tylko tytuł i opis nagłówka strony. */
const ADMIN_PAGES: NavItem[] = [
  { href: "/admin/users", label: "Użytkownicy", icon: "panel", title: "Użytkownicy", description: "Konta, zużycie tokenów, zablokowane próby i blokada kont.", adminOnly: true },
  { href: "/admin/security", label: "Bezpieczeństwo", icon: "security", title: "Bezpieczeństwo", description: "Zdarzenia bezpieczeństwa, przekroczenia limitów i zużycie tokenów z dzisiaj.", adminOnly: true },
];

/** Pozycja menu (albo podstrona panelu) dla bieżącej ścieżki (dokładne dopasowanie) albo null. */
export function navItemFor(pathname: string | null): NavItem | null {
  return ALL_ITEMS.find((i) => i.href === pathname) ?? ADMIN_PAGES.find((i) => i.href === pathname) ?? null;
}

/** Czy pozycja menu jest aktywna dla tej ścieżki. */
export function isNavActive(item: NavItem, pathname: string | null): boolean {
  return pathname === item.href || Boolean(item.activePrefix && pathname?.startsWith(item.activePrefix));
}

/** Strony pełnoekranowe bez menu, także dla zalogowanej osoby: rolka /rolka (nie ma jej w menu). */
export function isStandalonePath(pathname: string | null) {
  return pathname === "/rolka";
}

/** Strony bez menu: logowanie i powroty z logowania. */
export function isAuthPath(pathname: string | null) {
  return pathname === "/login" || Boolean(pathname?.startsWith("/login/")) || Boolean(pathname?.startsWith("/auth"));
}
