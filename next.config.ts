import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: ["10.5.0.2"],
  ...(process.env.SHANGRI_LA_ISOLATED_DEV === "1" && process.env.NODE_ENV === "development"
    ? { distDir: ".next/foundation-smoke" }
    : {}),
};

export default nextConfig;