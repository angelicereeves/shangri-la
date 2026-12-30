import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: ["10.5.0.2"],

  // firebase-admin/auth depends on jwks-rsa, which depends on the ESM-only
  // jose package. Vercel's Turbopack runtime otherwise externalizes
  // firebase-admin and emits a CommonJS require for that ESM dependency,
  // causing every authenticated Node route to fail before its handler runs.
  // Bundle the Admin SDK so the dependency graph is resolved by Turbopack.
  transpilePackages: ["firebase-admin"],

  ...(process.env.SHANGRI_LA_ISOLATED_DEV === "1" && process.env.NODE_ENV === "development"
    ? { distDir: ".next/foundation-smoke" }
    : {}),
};

export default nextConfig;
