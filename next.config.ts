import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Cache Components / Partial Prefetching are intentionally OFF.
  // Almost every page in MyTaskSpot is per-user and auth-gated (Supabase cookie
  // session), so there's little static content to prerender, and classic
  // request-time rendering keeps the auth + data code simple and predictable.
  cacheComponents: false,
  partialPrefetching: false,
  // Hide the round "N" Next.js dev-tools button (only ever shown in `npm run dev`).
  devIndicators: false,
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
