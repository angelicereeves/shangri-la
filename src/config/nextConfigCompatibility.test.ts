import { describe, expect, it } from "vitest";

import nextConfig from "../../next.config";

describe("Next.js server dependency compatibility", () => {
  it("bundles Firebase Admin for the Vercel Node runtime", () => {
    expect(nextConfig.transpilePackages).toContain(
      "firebase-admin",
    );
  });
});
