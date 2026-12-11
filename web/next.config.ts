import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  ...(process.env.NEXT_OUTPUT_EXPORT === "true"
    ? { output: "export" as const, trailingSlash: true }
    : {}),
  experimental: {
    externalDir: true,
  },
};

export default nextConfig;
