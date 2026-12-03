import type { NextConfig } from "next";

// Single-user local app: no auth rewrites, no telemetry endpoints. The server
// listens on 127.0.0.1 only (see package.json scripts). Standalone output is
// only for the npm package (scripts/pack-npm.sh); `make run` uses next start.
const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  typescript: {
    // Type-checking runs separately via `npm run type-check`.
    ignoreBuildErrors: true,
  },
  devIndicators: false,
  output: process.env.NEXT_OUTPUT === 'standalone' ? 'standalone' : undefined,
};

export default nextConfig;
