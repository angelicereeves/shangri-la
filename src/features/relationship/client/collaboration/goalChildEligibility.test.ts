import { describe, expect, it } from "vitest";

import { createGoalFixture } from "../../testing/projectionFixtures";

import type {
  SharedGoalMilestone,
  SharedGoalAction,
} from "@/lib/validation/relationship/projections/goalChildren";

import {
  getGoalChildEligibility,
  getGoalChildItemEligibility,
  isGoalActionParentAvailable,
} from "./goalChildEligibility";

import {
  canEditGoalConfiguration,
} from "./goalConfigurationEligibility";

const permissions = {
  canCollaborate: true,
  capabilities: [
    "children.manage",
    "children.progress",
    "configuration.edit",
  ],
};

const milestone: SharedGoalMilestone = {
  id: "milestone-a",
  title: "Milestone",
  status: "not_started",
  order: 0,
  priority: null,
  weight: null,
  plannedStartDate: null,
  targetDate: null,
  completedAt: null,
  version: 1,
};

const action: SharedGoalAction = {
  id: "action-a",
  title: "Action",
  milestoneId: milestone.id,
  status: "pending",
  order: 0,
  priority: null,
  isRequired: true,
  targetDate: null,
  estimatedDurationMinutes: null,
  completedAt: null,
  version: 1,
};

function createContent(
  goalStatus: ReturnType<
    typeof createGoalFixture
  >["goal"]["status"] = "active",
  milestoneStatus: SharedGoalMilestone["status"] =
    "not_started",
) {
  const fixture = createGoalFixture();

  return {
    ...fixture,
    goal: {
      ...fixture.goal,
      status: goalStatus,
    },
    milestones: {
      hasMore: false,
      items: [
        { ...milestone, status: milestoneStatus },
      ],
    },
    actions: {
      hasMore: false,
      items: [action],
    },
  };
}

describe("Goal collaboration lifecycle eligibility", () => {
  it.each([
    "not_started",
    "active",
    "paused",
    "completed",
    "abandoned",
  ] as const)(
    "allows configuration editing for %s goals",
    (status) => {
      expect(
        canEditGoalConfiguration(
          permissions,
          createContent(status),
        ),
      ).toBe(true);
    },
  );

  it.each(["completed", "abandoned"] as const)(
    "blocks structural changes for %s goals",
    (status) => {
      const content = createContent(status);

      for (const kind of ["milestone", "action"] as const) {
        expect(
          getGoalChildEligibility(
            permissions,
            content,
            kind,
          ),
        ).toMatchObject({
          canManage: false,
          canProgress: false,
          canCreate: false,
          canReorder: false,
        });
      }
    },
  );

  it.each(["not_started", "paused"] as const)(
    "allows nonactivation transitions for %s goals",
    (status) => {
      const content = createContent(status);

      expect(
        getGoalChildItemEligibility(
          permissions,
          content,
          "milestone",
          content.milestones.items[0],
        ).transitions,
      ).toEqual(["skip", "cancel"]);

      expect(
        getGoalChildItemEligibility(
          permissions,
          content,
          "action",
          action,
        ).transitions,
      ).toEqual(["skip", "cancel"]);
    },
  );

  it("allows activation transitions for active goals", () => {
    const content = createContent();

    expect(
      getGoalChildItemEligibility(
        permissions,
        content,
        "action",
        action,
      ).transitions,
    ).toEqual([
      "start",
      "complete",
      "skip",
      "cancel",
    ]);
  });

  it.each([
    ["completed", "reopen"],
    ["skipped", "reinstate"],
    ["cancelled", "reinstate"],
  ] as const)(
    "allows %s milestones to use %s while paused",
    (status, transition) => {
      const content = createContent("paused", status);

      expect(
        getGoalChildItemEligibility(
          permissions,
          content,
          "milestone",
          content.milestones.items[0],
        ).transitions,
      ).toEqual([transition]);
    },
  );

  it.each(["not_started", "in_progress"] as const)(
    "allows actions under %s milestones",
    (status) => {
      const content = createContent("active", status);

      expect(
        isGoalActionParentAvailable(
          content,
          milestone.id,
        ),
      ).toBe(true);

      expect(
        getGoalChildItemEligibility(
          permissions,
          content,
          "action",
          action,
        ).canEdit,
      ).toBe(true);
    },
  );

  it.each([
    "completed",
    "skipped",
    "cancelled",
  ] as const)(
    "blocks actions under %s milestones",
    (status) => {
      const content = createContent("active", status);

      expect(
        isGoalActionParentAvailable(
          content,
          milestone.id,
        ),
      ).toBe(false);

      expect(
        getGoalChildItemEligibility(
          permissions,
          content,
          "action",
          action,
        ),
      ).toEqual({
        canEdit: false,
        transitions: [],
      });
    },
  );

  it("allows goal-level actions", () => {
    const content = createContent();

    const goalAction = {
      ...action,
      milestoneId: null,
    };

    content.actions.items = [goalAction];

    expect(
      isGoalActionParentAvailable(content, null),
    ).toBe(true);

    expect(
      getGoalChildItemEligibility(
        permissions,
        content,
        "action",
        goalAction,
      ).canEdit,
    ).toBe(true);
  });

  it("blocks actions whose parent cannot be verified", () => {
    const content = createContent();

    content.milestones.items = [];

    expect(
      getGoalChildItemEligibility(
        permissions,
        content,
        "action",
        action,
      ),
    ).toEqual({
      canEdit: false,
      transitions: [],
    });
  });

  it("does not bypass collaboration capabilities", () => {
    const content = createContent();

    expect(
      getGoalChildItemEligibility(
        {
          canCollaborate: true,
          capabilities: ["configuration.edit"],
        },
        content,
        "action",
        action,
      ),
    ).toEqual({
      canEdit: false,
      transitions: [],
    });
  });
});
