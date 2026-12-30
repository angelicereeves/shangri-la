import { describe, expect, it } from "vitest";

import {
  createGoalFixture,
} from "../../testing/projectionFixtures";

import {
  canEditGoalConfiguration,
  getGoalConfigurationFingerprint,
} from "./goalConfigurationEligibility";

const permissions = {
  canCollaborate: true,
  capabilities: ["configuration.edit"],
};

describe("Collaborative Goal configuration eligibility", () => {
  it("allows explicit configuration permission", () => {
    expect(canEditGoalConfiguration(
      permissions,
      createGoalFixture(),
    )).toBe(true);
  });

  it("requires collaboration access", () => {
    expect(canEditGoalConfiguration({
      ...permissions,
      canCollaborate: false,
    }, createGoalFixture())).toBe(false);
  });

  it.each([
    "children.manage",
    "children.progress",
    "progress.add",
    "history.edit",
  ])("rejects unrelated capability %s", (capability) => {
    expect(canEditGoalConfiguration({
      canCollaborate: true,
      capabilities: [capability],
    }, createGoalFixture())).toBe(false);
  });

  it.each([
    0,
    -1,
    1.5,
    Number.MAX_SAFE_INTEGER,
    Number.MAX_SAFE_INTEGER + 1,
  ])("rejects unavailable versions %s", (version) => {
    const content = createGoalFixture();

    expect(canEditGoalConfiguration(
      permissions,
      {
        ...content,
        concurrency: {
          ...content.concurrency,
          version,
        },
      },
    )).toBe(false);
  });

  it("invalidates fingerprints when the goal changes", () => {
    const content = createGoalFixture();

    expect(getGoalConfigurationFingerprint({
      ...content,
      goal: {
        ...content.goal,
        title: "Updated goal",
      },
    })).not.toBe(
      getGoalConfigurationFingerprint(content),
    );
  });

  it("invalidates fingerprints when the version changes", () => {
    const content = createGoalFixture();

    expect(getGoalConfigurationFingerprint({
      ...content,
      concurrency: {
        ...content.concurrency,
        version: content.concurrency.version + 1,
      },
    })).not.toBe(
      getGoalConfigurationFingerprint(content),
    );
  });
});
