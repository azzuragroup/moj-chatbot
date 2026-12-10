import type { Metadata, Viewport } from "next";
import Reel from "@/components/reel/Reel";
import { PRODUCT_NAME } from "@/lib/product";
import { siteAddress } from "@/lib/reelCore";

/**
 * /rolka – 15-sekundowa rolka do nagrania i wysłania (pionowo 9:16). Dostępna bez logowania
 * (lib/authRedirect.ts, isPublicPath), bez menu i bez linku w menu. Nie czyta bazy, nie pokazuje
 * danych osoby i nie wywołuje modelu. Adres aplikacji: NEXT_PUBLIC_SITE_URL (bez niej – sama nazwa).
 */

export const metadata: Metadata = {
  title: `Rolka – ${PRODUCT_NAME}`,
  description: "Krótka prezentacja asystenta: problem, trzy umiejętności i adres aplikacji.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#020c15",
};

export default function RolkaPage() {
  return <Reel address={siteAddress(process.env.NEXT_PUBLIC_SITE_URL)} />;
}
