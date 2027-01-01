import type { NextConfig } from "next";
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";

// Gives `next dev` real local bindings (D1, Durable Objects) via wrangler's
// platform proxy. No-op in production builds.
initOpenNextCloudflareForDev();

const nextConfig: NextConfig = {
  // cacheComponents/PPR is not supported by @opennextjs/cloudflare yet
  // (hangs on setTimeout in workerd) -- disabled on purpose.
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
