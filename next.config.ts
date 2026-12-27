import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // `npm run proba` on the phone: Next must accept the computer's address on the home network.
  ...(process.env.PROBA === "1" ? { allowedDevOrigins: (process.env.PROBA_LAN ?? "").split(",").filter(Boolean) } : {}),
  // No other site may show the game in a frame, and files are only what they say they are.
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        { key: "X-Frame-Options", value: "DENY" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Content-Security-Policy", value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
      ],
    },
    // Pictures and sounds never change under the same name (a new picture gets a new name): phones keep them for a month.
    ...["/assets/:path*", "/brand/:path*", "/icons/:path*", "/sounds/:path*", "/pozadine/:path*", "/:file(pozadina|stadion|gol-stadion).webp"].map((source) => ({
      source,
      headers: [{ key: "Cache-Control", value: "public, max-age=2592000" }],
    })),
  ],
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
