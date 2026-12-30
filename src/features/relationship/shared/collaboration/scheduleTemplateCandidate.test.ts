import {
  describe,
  expect,
  it,
} from "vitest";

import {
  createTestScheduleTemplate,
  createTestScheduleActivity,
} from "@/features/schedule/testing/fixtures";

import {
  buildScheduleTemplateCandidate,
} from "./scheduleTemplateCandidate";

const now = "2026-12-28T14:00:00.000Z";

const options = {
  occurredAt: now,
  newActivityId: "new-activity",
  hasDependencies: false,
};

function fixture() {
  return createTestScheduleTemplate({
    activities: [
      createTestScheduleActivity({
        id: "activity-a",
        sortOrder: 0,
      }),
      createTestScheduleActivity({
        id: "activity-b",
        sortOrder: 1,
      }),
    ],
  });
}

describe("collaborative template candidate construction", () => {
  it("updates metadata and increments the version", () => {
    const existing = fixture();

    const result = buildScheduleTemplateCandidate(
      existing,
      "template.update",
      {
        expectedVersion: existing.version,
        changes: { name: "Updated template" },
      },
      options,
    );

    expect(result.changed).toBe(true);
    expect(result.template.name).toBe("Updated template");
    expect(result.template.version)
      .toBe(existing.version + 1);
    expect(result.template.updatedAt).toBe(now);
    expect(result.template.createdAt)
      .toBe(existing.createdAt);
    expect(result.template.userId).toBe(existing.userId);
    expect(result.template.activities)
      .toEqual(existing.activities);
  });

  it("allows metadata edits on templates with dependencies", () => {
    const existing = fixture();

    expect(
      buildScheduleTemplateCandidate(
        existing,
        "template.update",
        {
          expectedVersion: existing.version,
          changes: { name: "New name" },
        },
        {
          ...options,
          hasDependencies: true,
        },
      ).changed,
    ).toBe(true);
  });

  it("adds an activity with authoritative identity and timestamps", () => {
    const existing = fixture();
    const activity = existing.activities[0];

    const result = buildScheduleTemplateCandidate(
      existing,
      "activity.add",
      {
        expectedVersion: existing.version,
        activity: {
          title: activity.title,
          category: activity.category,
          color: activity.color,
          icon: activity.icon,
          timing: activity.timing,
          priority: activity.priority,
          optional: activity.optional,
        },
      },
      options,
    );

    expect(result.template.activities).toHaveLength(3);

    expect(result.template.activities[2])
      .toMatchObject({
        id: options.newActivityId,
        createdAt: now,
        updatedAt: now,
        sortOrder: 2,
      });
  });

  it("updates an activity without removing private notes", () => {
    const existing = fixture();

    existing.activities[0].notes = "Private notes";

    const result = buildScheduleTemplateCandidate(
      existing,
      "activity.update",
      {
        expectedVersion: existing.version,
        activityId: "activity-a",
        changes: { title: "Updated activity" },
      },
      options,
    );

    expect(result.template.activities[0])
      .toMatchObject({
        title: "Updated activity",
        notes: "Private notes",
        updatedAt: now,
      });

    expect(result.template.activities[1])
      .toEqual(existing.activities[1]);
  });

  it("removes an unprotected activity", () => {
    const existing = fixture();

    const result = buildScheduleTemplateCandidate(
      existing,
      "activity.remove",
      {
        expectedVersion: existing.version,
        activityId: "activity-a",
      },
      options,
    );

    expect(result.template.activities).toHaveLength(1);

    expect(result.template.activities[0])
      .toMatchObject({
        id: "activity-b",
        sortOrder: 0,
      });
  });

  it("reorders activities", () => {
    const existing = fixture();

    const result = buildScheduleTemplateCandidate(
      existing,
      "activity.reorder",
      {
        expectedVersion: existing.version,
        activityIds: ["activity-b", "activity-a"],
      },
      options,
    );

    expect(
      result.template.activities.map(
        (activity) => activity.id,
      ),
    ).toEqual(["activity-b", "activity-a"]);

    expect(
      result.template.activities.map(
        (activity) => activity.sortOrder,
      ),
    ).toEqual([0, 1]);
  });

  it("rejects structural edits on dependent templates", () => {
    const existing = fixture();

    expect(() =>
      buildScheduleTemplateCandidate(
        existing,
        "activity.remove",
        {
          expectedVersion: existing.version,
          activityId: "activity-a",
        },
        {
          ...options,
          hasDependencies: true,
        },
      ),
    ).toThrow();
  });

  it("rejects removal of activities containing private notes", () => {
    const existing = fixture();

    existing.activities[0].notes = "Private notes";

    expect(() =>
      buildScheduleTemplateCandidate(
        existing,
        "activity.remove",
        {
          expectedVersion: existing.version,
          activityId: "activity-a",
        },
        options,
      ),
    ).toThrow();
  });

  it("rejects stale versions", () => {
    const existing = fixture();

    expect(() =>
      buildScheduleTemplateCandidate(
        existing,
        "template.update",
        {
          expectedVersion: existing.version + 1,
          changes: { name: "Stale update" },
        },
        options,
      ),
    ).toThrow();
  });

  it("rejects archived templates", () => {
    const existing = {
      ...fixture(),
      archived: true,
    };

    expect(() =>
      buildScheduleTemplateCandidate(
        existing,
        "template.update",
        {
          expectedVersion: existing.version,
          changes: { name: "Archived update" },
        },
        options,
      ),
    ).toThrow();
  });

  it("rejects incomplete activity ordering", () => {
    const existing = fixture();

    expect(() =>
      buildScheduleTemplateCandidate(
        existing,
        "activity.reorder",
        {
          expectedVersion: existing.version,
          activityIds: ["activity-a"],
        },
        options,
      ),
    ).toThrow();
  });

  it("detects unchanged metadata", () => {
    const existing = fixture();

    const result = buildScheduleTemplateCandidate(
      existing,
      "template.update",
      {
        expectedVersion: existing.version,
        changes: { name: existing.name },
      },
      options,
    );

    expect(result.changed).toBe(false);
    expect(result.template).toEqual(existing);
    expect(result.changedFields).toEqual([]);
  });

  it("detects unchanged activity edits", () => {
    const existing = fixture();

    const result = buildScheduleTemplateCandidate(
      existing,
      "activity.update",
      {
        expectedVersion: existing.version,
        activityId: "activity-a",
        changes: {
          title: existing.activities[0].title,
        },
      },
      options,
    );

    expect(result.changed).toBe(false);
  });

  it("does not mutate the original template", () => {
    const existing = fixture();
    const original = structuredClone(existing);

    buildScheduleTemplateCandidate(
      existing,
      "activity.remove",
      {
        expectedVersion: existing.version,
        activityId: "activity-a",
      },
      options,
    );

    expect(existing).toEqual(original);
  });
});
