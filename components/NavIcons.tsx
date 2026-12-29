import type { ReactNode } from "react";
import type { NavIcon } from "./nav";

/** Proste ikony liniowe (24×24, kolor z currentColor). Ozdobne – ukryte przed czytnikami ekranu. */
function Svg({ children, size = 20 }: { children: ReactNode; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

const PATHS: Record<NavIcon, ReactNode> = {
  chat: <path d="M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-7l-5 4v-4H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z" />,
  history: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  knowledge: (
    <>
      <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v14H6.5A2.5 2.5 0 0 0 4 19.5z" />
      <path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5" />
      <path d="M8 7.5h8M8 11h6" />
    </>
  ),
  analyze: (
    <>
      <circle cx="10.5" cy="10.5" r="6" />
      <path d="M15 15l5.5 5.5M8 10.5h5M10.5 8v5" />
    </>
  ),
  triage: (
    <>
      <path d="M3 13l2.5-7.5A2 2 0 0 1 7.4 4h9.2a2 2 0 0 1 1.9 1.5L21 13v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
      <path d="M3 13h5l1.5 2.5h5L16 13h5" />
    </>
  ),
  compare: (
    <>
      <rect x="3" y="4" width="7.5" height="16" rx="1.5" />
      <rect x="13.5" y="4" width="7.5" height="16" rx="1.5" />
      <path d="M5.5 9h2.5M16 9h2.5M16 13h2.5" />
    </>
  ),
  missions: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="4.5" />
      <circle cx="12" cy="12" r="0.8" fill="currentColor" />
    </>
  ),
  briefings: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M7 8.5h6M7 12h10M7 15.5h10" />
      <path d="M16 7.5h1.5v2H16z" />
    </>
  ),
  travel: <path d="M10.5 13.5L4 11l1.5-1.5 7 .5 4-4.5a2 2 0 0 1 3 3l-4.5 4 .5 7L14 21l-2.5-6.5L8 18v2.5L6.5 22l-1-3.5L2 17.5 3.5 16H6z" />,
  planner: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M3 10h18M8 3v4M16 3v4M7.5 14h3M13.5 14h3M7.5 17.5h3" />
    </>
  ),
  articles: (
    <>
      <path d="M5 3h9l5 5v13H5z" />
      <path d="M14 3v5h5M8.5 12.5h7M8.5 16.5h4.5" />
    </>
  ),
  profile: (
    <>
      <circle cx="12" cy="8.5" r="4" />
      <path d="M4 21a8 8 0 0 1 16 0" />
    </>
  ),
  panel: (
    <>
      <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
    </>
  ),
  security: (
    <>
      <path d="M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6z" />
      <path d="M9 12l2 2 4-4" />
    </>
  ),
};

export function NavIconSvg({ name }: { name: NavIcon }) {
  return <Svg>{PATHS[name]}</Svg>;
}

export function MenuIcon() {
  return (
    <Svg size={22}>
      <path d="M4 7h16M4 12h16M4 17h16" />
    </Svg>
  );
}

export function CloseIcon() {
  return (
    <Svg size={22}>
      <path d="M6 6l12 12M18 6L6 18" />
    </Svg>
  );
}

export function LogoutIcon() {
  return (
    <Svg size={18}>
      <path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 16l-4-4 4-4M6 12h10" />
    </Svg>
  );
}
