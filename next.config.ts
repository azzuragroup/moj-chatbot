import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Znaczek „N” trybu deweloperskiego (tylko npm run dev) w prawym dolnym rogu,
  // żeby nie zasłaniał przycisku „Wyloguj” w menu po lewej.
  devIndicators: {
    position: "bottom-right",
  },
};

export default nextConfig;
