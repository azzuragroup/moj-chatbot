import { ImageResponse } from "next/og";
import { brandMarkDataUri } from "@/lib/brandMark";

// Ikona na ekran początkowy iPhone'a i do manifestu (PNG). Ten sam znak co app/icon.svg,
// bez zaokrągleń – system sam przycina rogi.
export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    // eslint-disable-next-line @next/next/no-img-element
    <img src={brandMarkDataUri(false)} width={180} height={180} alt="" />,
    { ...size },
  );
}
