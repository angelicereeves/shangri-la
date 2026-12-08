import { describe, expect, it } from "vitest";

import {
  goalDocumentSchema,
} from "@/lib/validation/goalDocument";

import {
  goalRevisionSchema,
} from "@/lib/validation/goalRevision";

import {
  validateGoalDocumentRevisionConsistency,
  validateGoalHistoricalRevisionCollectionReferences,
  validateGoalRevisionHistory,
} from "../utils/goalRevisionIntegrity";

import {
  createGoalRevisionIntegrityFixture,
} from "./revisionIntegrityFixtures";

describe("Revision integrity fixtures", () => {
  it("creates a schema-valid authoritative goal", () => {
    const { goal } =
      createGoalRevisionIntegrityFixture();

    expect(
      goalDocumentSchema.parse(goal),
    ).toEqual(goal);
  });

  it.each([
    "configuration",
    "measurement",
    "planning",
    "structure",
  ] as const)(
    "creates a schema-valid %s revision",
    (type) => {
      const fixture =
        createGoalRevisionIntegrityFixture();

      const revision = fixture[type];

      expect(
        goalRevisionSchema.parse(revision),
      ).toEqual(revision);
    },
  );

  it("creates consistent authoritative references", () => {
    const { goal, revisions, context } =
      createGoalRevisionIntegrityFixture();

    expect(
      validateGoalDocumentRevisionConsistency(
        goal,
        revisions,
        context,
      ),
    ).toEqual({
      valid: true,
      issues: [],
    });
  });

  it("creates consistent historical references", () => {
    const { revisions, context } =
      createGoalRevisionIntegrityFixture();

    expect(
      validateGoalHistoricalRevisionCollectionReferences(
        revisions,
        context,
      ),
    ).toEqual({
      valid: true,
      issues: [],
    });
  });

  it.each([
    "configuration",
    "measurement",
    "planning",
    "structure",
  ] as const)(
    "creates a valid initial %s history",
    (type) => {
      const fixture =
        createGoalRevisionIntegrityFixture();

      expect(
        validateGoalRevisionHistory(
          type,
          [fixture[type]],
          fixture.context,
        ),
      ).toEqual({
        valid: true,
        issues: [],
      });
    },
  );

  it("creates independent fixture instances", () => {
    const first =
      createGoalRevisionIntegrityFixture();

    const second =
      createGoalRevisionIntegrityFixture();

    expect(first).toEqual(second);

    expect(first.goal).not.toBe(second.goal);

    expect(first.revisions).not.toBe(
      second.revisions,
    );

    expect(first.goal.associations).not.toBe(
      second.goal.associations,
    );

    expect(
      first.configuration.associations.tags,
    ).not.toBe(
      second.configuration.associations.tags,
    );

    expect(first.structure.milestones).not.toBe(
      second.structure.milestones,
    );

    first.goal.title = "Changed goal";

    first.configuration.title =
      "Changed configuration";

    expect(second.goal.title).toBe(
      "Learn Albanian",
    );

    expect(second.configuration.title).toBe(
      "Learn Albanian",
    );
  });

  it("uses the same revision instances throughout a fixture", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    expect(fixture.revisions[0]).toBe(
      fixture.configuration,
    );

    expect(fixture.revisions[1]).toBe(
      fixture.measurement,
    );

    expect(fixture.revisions[2]).toBe(
      fixture.planning,
    );

    expect(fixture.revisions[3]).toBe(
      fixture.structure,
    );
  });
});