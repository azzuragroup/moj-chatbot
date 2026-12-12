import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { PRODUCT_DESCRIPTION, PRODUCT_NAME, PRODUCT_TAGLINE } from "@/lib/product";
import { Inter, Manrope } from "next/font/google";
import AppShell from "@/components/AppShell";
import { CurrentUserProvider } from "@/components/CurrentUser";
import SessionGuard from "@/components/SessionGuard";
import { getCurrentUser } from "@/lib/supabase/server";
import { isAdminEmail } from "@/lib/admin";
import "./globals.css";

const inter = Inter({ subsets: ["latin", "latin-ext"], variable: "--font-inter" });
const manrope = Manrope({ subsets: ["latin", "latin-ext"], variable: "--font-manrope" });

// Adres bazowy z NEXT_PUBLIC_SITE_URL: pełne adresy obrazu podglądu i ikon w metadanych.
// Bez zmiennej (np. lokalnie) – adres serwera deweloperskiego.
function siteUrl() {
  try {
    return new URL(process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000");
  } catch {
    return new URL("http://localhost:3000");
  }
}

export const metadata: Metadata = {
  metadataBase: siteUrl(),
  title: { default: PRODUCT_NAME, template: `%s – ${PRODUCT_NAME}` },
  description: PRODUCT_DESCRIPTION,
  applicationName: PRODUCT_NAME,
  openGraph: {
    type: "website",
    locale: "pl_PL",
    siteName: PRODUCT_NAME,
    title: PRODUCT_NAME,
    description: PRODUCT_TAGLINE,
  },
  twitter: { card: "summary_large_image", title: PRODUCT_NAME, description: PRODUCT_TAGLINE },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0b1622" },
  ],
};

// Ustawia zapamiętany motyw, zanim strona się narysuje (bez mignięcia).
// Bez zapisanego wyboru motyw wynika z ustawienia systemu (CSS).
// Klasa „js”: strona powitalna wie, że animacja rozmowy ruszy (bez JS widać cały tekst).
const THEME_SCRIPT = `document.documentElement.classList.add("js");try{var t=localStorage.getItem("motyw");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}`;

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Kto jest zalogowany – ustala serwer (zweryfikowana sesja). E-mail, imię i avatar trafiają tylko do nagłówka.
  const user = await getCurrentUser();
  return (
    <html lang="pl" className={`${inter.variable} ${manrope.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        <SessionGuard />
        <CurrentUserProvider
          user={
            user?.email
              ? { email: user.email, name: user.name, avatarUrl: user.avatarUrl, isAdmin: isAdminEmail(user.email) }
              : null
          }
        >
          <AppShell>{children}</AppShell>
        </CurrentUserProvider>
      </body>
    </html>
  );
}
