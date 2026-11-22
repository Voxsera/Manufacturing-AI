import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Cache Components and Partial Prefetching are switched off for now: every screen
  // renders in the browser from the bundled data snapshot, so they add nothing yet and
  // their dev-time "instant navigation" checks only produce noise. Revisit when the
  // backend serves live data.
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
