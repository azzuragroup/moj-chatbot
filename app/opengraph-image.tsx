import { ImageResponse } from "next/og";
import { BRAND_BLUE, BRAND_NAVY, brandMarkDataUri } from "@/lib/brandMark";
import { PRODUCT_NAME, PRODUCT_TAGLINE } from "@/lib/product";

// Podgląd linku (Facebook, LinkedIn, komunikatory): styl strony powitalnej – jasne tło,
// granatowy nagłówek z niebieskim akcentem, dużo wolnego miejsca. Adres obrazu jest pełny
// dzięki metadataBase w app/layout.tsx (NEXT_PUBLIC_SITE_URL).
export const alt = `${PRODUCT_NAME} – ${PRODUCT_TAGLINE}`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  const [first, second] = PRODUCT_TAGLINE.split(". ");
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "72px 80px",
          background: "#ffffff",
          borderTop: `14px solid ${BRAND_NAVY}`,
          color: BRAND_NAVY,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 24 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={brandMarkDataUri()} width={84} height={84} alt="" />
          <div style={{ fontSize: 38, fontWeight: 700 }}>{PRODUCT_NAME}</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", fontSize: 76, fontWeight: 700, lineHeight: 1.1 }}>
          <div>{`${first}.`}</div>
          <div style={{ color: BRAND_BLUE }}>{second}</div>
        </div>
        <div style={{ fontSize: 30, color: "#4a5868" }}>Dla handlowców i doradców technicznych Azzura Group</div>
      </div>
    ),
    { ...size },
  );
}
