import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  distDir: ".next-cache",
  reactStrictMode: true,
  turbopack: {
    root: process.cwd(),
  },
};

export default nextConfig;
