import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  distDir: ".next-cache",
  reactStrictMode: true,
  experimental: {
    agentUpgrade: "security",
  },
  turbopack: {
    root: process.cwd(),
  },
};

export default nextConfig;
