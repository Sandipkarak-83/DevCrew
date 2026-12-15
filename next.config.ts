import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  distDir: ".next-cache",
  output: "standalone",
  reactStrictMode: true,
  experimental: {
    agentUpgrade: "security",
  },
  turbopack: {
    root: process.cwd(),
  },
};

export default nextConfig;
