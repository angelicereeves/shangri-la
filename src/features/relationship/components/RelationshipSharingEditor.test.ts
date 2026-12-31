import { describe, expect, it } from "vitest";

import {
  defaultSharingConfiguration,
  isSharingConfigurationValid,
} from "./RelationshipSharingEditor";

const definition = {
  module: "growth" as const,
  resourceType: "skill",
  singularLabel: "Skill",
  pluralLabel: "Skills",
  supportedModes: ["associated", "shared", "collaborative"] as const,
  collaborativeCapabilities: [
    {
      id: "configuration.edit",
      label: "Edit presentation",
      description: "Edit presentation.",
    },
  ],
};

describe("RelationshipSharingEditor configuration", () => {
  it("defaults a connected share to least-privileged view access", () => {
    const configuration = defaultSharingConfiguration(true);

    expect(configuration).toEqual({ mode: "shared", capabilities: [] });
    expect(isSharingConfigurationValid(configuration, definition, true)).toBe(true);
  });

  it("keeps an unconnected relationship private", () => {
    const configuration = defaultSharingConfiguration(false);

    expect(configuration.mode).toBe("associated");
    expect(isSharingConfigurationValid(configuration, definition, false)).toBe(true);
  });

  it("still rejects collaborative access without explicit permissions", () => {
    expect(
      isSharingConfigurationValid(
        { mode: "collaborative", capabilities: [] },
        definition,
        true,
      ),
    ).toBe(false);
  });
});
