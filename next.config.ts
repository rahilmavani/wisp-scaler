import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // A self-contained server for Docker (`node server.js`), no node_modules needed at runtime.
  output: "standalone",
  // The Sarvam reminder agent from the Paytm build calls these paths; only the host needs changing.
  async rewrites() {
    return [
      { source: "/webhooks/sarvam/call", destination: "/api/webhooks/sarvam" },
      { source: "/webhooks/sarvam/tool/send-link", destination: "/api/webhooks/sarvam/send-link" },
    ];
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
