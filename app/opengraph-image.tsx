import { ImageResponse } from "next/og";
import { BRAND_ACCENT_ON_NAVY, BRAND_NAVY, BRAND_NAVY_DEEP, brandMarkDataUri } from "@/lib/brandMark";
import { PRODUCT_NAME, PRODUCT_TAGLINE } from "@/lib/product";

// Podgląd linku (Facebook, LinkedIn, komunikatory) w stylu nagłówka strony powitalnej:
// granatowe przejście z niebieską poświatą, białe hasło z jasnoniebieskim akcentem,
// dużo wolnego miejsca. Adres obrazu jest pełny dzięki metadataBase (lib/siteUrl.ts).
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
          color: "#ffffff",
          backgroundColor: BRAND_NAVY_DEEP,
          backgroundImage: `radial-gradient(900px 480px at 88% -12%, rgba(2, 125, 199, 0.38), transparent 62%), linear-gradient(180deg, ${BRAND_NAVY} 0%, ${BRAND_NAVY_DEEP} 100%)`,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 24 }}>
          <div style={{ display: "flex", borderRadius: 22, border: "2px solid rgba(255, 255, 255, 0.22)" }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={brandMarkDataUri()} width={80} height={80} alt="" />
          </div>
          <div style={{ fontSize: 36, fontWeight: 700 }}>{PRODUCT_NAME}</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", fontSize: 80, fontWeight: 700, lineHeight: 1.08, letterSpacing: -1 }}>
          <div>{`${first}.`}</div>
          <div style={{ color: BRAND_ACCENT_ON_NAVY }}>{second}</div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 20, fontSize: 28, color: "#c9d6e3" }}>
          <div style={{ width: 48, height: 4, borderRadius: 2, background: BRAND_ACCENT_ON_NAVY }} />
          <div>Dla handlowców i doradców technicznych Azzura Group</div>
        </div>
      </div>
    ),
    { ...size },
  );
}
