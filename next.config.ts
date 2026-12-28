import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Znaczek „N” trybu deweloperskiego (tylko npm run dev) w prawym dolnym rogu,
  // żeby nie zasłaniał przycisku „Wyloguj” w menu po lewej.
  devIndicators: {
    position: "bottom-right",
  },
  // Dodawanie filmów w Planerze działa tylko na komputerze (npm run dev). W internecie zostaje zwykły limit 10 MB.
  ...(process.env.NODE_ENV === "development" && { experimental: { proxyClientMaxBodySize: "200mb" as const } }),
};

export default nextConfig;
