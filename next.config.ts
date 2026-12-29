import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Obca strona nie pokaże aplikacji w ramce, a adresy rozmów nie wychodzą do innych stron.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
  // Znaczek „N” trybu deweloperskiego (tylko npm run dev) w prawym dolnym rogu,
  // żeby nie zasłaniał przycisku „Wyloguj” w menu po lewej.
  devIndicators: {
    position: "bottom-right",
  },
  // Dodawanie filmów w Planerze działa tylko na komputerze (npm run dev). W internecie zostaje zwykły limit 10 MB.
  ...(process.env.NODE_ENV === "development" && { experimental: { proxyClientMaxBodySize: "200mb" as const } }),
};

export default nextConfig;
