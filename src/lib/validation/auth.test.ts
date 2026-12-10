import { describe, expect, it } from "vitest";
import { loginSchema, registerFormSchema, resetPasswordSchema } from "./auth";

describe("authentication input", () => {
  it("normalizes email consistently without modifying passwords", () => {
    const email = "  PERSON@Example.Test ";
    const password = "  example-password  ";
    expect(loginSchema.parse({ email, password })).toEqual({ email: "person@example.test", password });
    expect(resetPasswordSchema.parse({ email })).toEqual({ email: "person@example.test" });
  });

  it("rejects mismatched confirmation and keeps existing short login passwords valid", () => {
    const input = { email: "person@example.test", password: "too-short", displayName: "Person" };
    const result = registerFormSchema.safeParse({ ...input, confirmPassword: "different" });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.path).toEqual(["confirmPassword"]);
    expect(loginSchema.safeParse({ ...input, password: "short" }).success).toBe(true);
  });
});
