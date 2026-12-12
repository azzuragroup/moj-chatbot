import type { MetadataRoute } from "next";
import { BRAND_NAVY } from "@/lib/brandMark";
import { PRODUCT_DESCRIPTION, PRODUCT_NAME, PRODUCT_SHORT_NAME } from "@/lib/product";

/** Opis aplikacji dla przeglądarki (nazwa, ikona, kolory). Bez trybu offline. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: PRODUCT_NAME,
    short_name: PRODUCT_SHORT_NAME,
    description: PRODUCT_DESCRIPTION,
    lang: "pl",
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: BRAND_NAVY,
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/apple-icon", sizes: "180x180", type: "image/png" },
    ],
  };
}
