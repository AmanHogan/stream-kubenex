import type { NextConfig } from "next";

// In the cluster, nginx (in the stream pod) sends /api and /media to FastAPI and
// the disk, and everything else here. In `npm run dev` there is no nginx, so
// these rewrites send /api and /media to the live server instead.
// STREAM_API overrides it, for example http://localhost:8000.
const STREAM_API = process.env.STREAM_API ?? "http://192.168.4.247";
const isDev = process.env.NODE_ENV === "development";

const nextConfig: NextConfig = {
  // A small self-contained server.js for the container image.
  output: "standalone",
  // The browser loads pictures straight from /media; no image server needed.
  images: { unoptimized: true },
  // Tailwind v4 runs as a Turbopack loader (no PostCSS config).
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
  async rewrites() {
    if (!isDev) return [];
    return [
      { source: "/api/:path*", destination: `${STREAM_API}/api/:path*` },
      { source: "/media/:path*", destination: `${STREAM_API}/media/:path*` },
    ];
  },
};

export default nextConfig;
