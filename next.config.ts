import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // A self-contained server for Docker (`node server.js`), no node_modules needed at runtime.
  output: "standalone",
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
