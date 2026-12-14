import type { NextConfig } from "next";

// Where the Signal backend (FastAPI) runs. On a laptop that is port 8000; once hosted,
// set SIGNAL_API_URL to the backend's address. The browser only ever talks to this
// website: every /api/... request is passed on to the backend here, so the browser
// never needs the backend's address and never holds any AWS key.
const API_URL = (process.env.SIGNAL_API_URL ?? "http://127.0.0.1:8000").replace(/\/$/, "");

const nextConfig: NextConfig = {
  // Cache Components and Partial Prefetching are switched off: the screens render in the
  // browser from the data the backend returns, so they add nothing yet.
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${API_URL}/api/:path*` }];
  },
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
