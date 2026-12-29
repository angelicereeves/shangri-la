import { describe, expect, it } from "vitest";

import {
  validateRelationshipIntegrationArgs,
} from "./relationship-integration-args.mjs";

describe("Relationship integration runner arguments", () => {
  it("allows the complete suite with no forwarded arguments", () => {
    expect(validateRelationshipIntegrationArgs([])).toEqual([]);
  });

  it("allows Relationship integration files and test-name filters", () => {
    expect(
      validateRelationshipIntegrationArgs([
        "src\\features\\relationship\\server\\integration\\relationshipLifecycle.integration.ts",
        "-t",
        "revocation",
      ]),
    ).toEqual([
      "src\\features\\relationship\\server\\integration\\relationshipLifecycle.integration.ts",
      "-t",
      "revocation",
    ]);

    expect(
      validateRelationshipIntegrationArgs([
        "--testNamePattern=connected-user Journal",
      ]),
    ).toEqual([
      "--testNamePattern=connected-user Journal",
    ]);
  });

  it.each([
    ["--config", "vitest.other.config.ts"],
    ["--root", "C:/tmp"],
    ["--maxWorkers", "8"],
    ["src/features/growth/server/growth.integration.ts"],
    ["-t"],
  ])("rejects unsafe arguments %j", (...args) => {
    expect(() =>
      validateRelationshipIntegrationArgs(args),
    ).toThrow();
  });
});
