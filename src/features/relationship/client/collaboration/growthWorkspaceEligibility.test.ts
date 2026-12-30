import { describe, expect, it } from "vitest";

import { GROWTH_VALIDATION_LIMITS } from "@/config/growth";

import {
  createGrowthLearningFixture,
  createGrowthPathFixture,
} from "../../testing/projectionFixtures";

import {
  canAdvanceGrowthVersion,
  hasGrowthCapability,
  canEditGrowthLearningProgress,
  canManageGrowthChildren,
  canProgressGrowthChildren,
  getGrowthWorkspaceFingerprint,
} from "./growthWorkspaceEligibility";

const permissions = {
  canCollaborate: true,
  capabilities: [
    "configuration.edit",
    "progress.edit",
    "children.manage",
    "children.progress",
  ],
};

const readOnly = {
  canCollaborate: false,
  capabilities: permissions.capabilities,
};

describe("Growth workspace version eligibility", () => {
  it.each([
    0,
    -1,
    1.5,
    NaN,
    Infinity,
    GROWTH_VALIDATION_LIMITS.maximumVersion,
  ])("rejects invalid or exhausted version %s", version => {
    expect(canAdvanceGrowthVersion(version)).toBe(false);
  });

  it.each([
    1,
    2,
    GROWTH_VALIDATION_LIMITS.maximumVersion - 1,
  ])("accepts advanceable version %s", version => {
    expect(canAdvanceGrowthVersion(version)).toBe(true);
  });
});

describe("Growth workspace permissions", () => {
  it("requires collaboration access", () => {
    expect(
      hasGrowthCapability(readOnly, "children.manage"),
    ).toBe(false);
  });

  it("requires the exact capability", () => {
    expect(
      hasGrowthCapability(
        {
          canCollaborate: true,
          capabilities: ["configuration.edit"],
        },
        "children.manage",
      ),
    ).toBe(false);
  });

  it("recognizes granted capabilities", () => {
    expect(
      hasGrowthCapability(permissions, "children.manage"),
    ).toBe(true);
  });
});

describe("Learning progress eligibility", () => {
  const learning = createGrowthLearningFixture();

  const manual = {
    ...learning,
    progress: {
      ...learning.progress,
      progressMode: "manual" as const,
    },
  };

  it("allows manual progress", () => {
    expect(
      canEditGrowthLearningProgress(permissions, manual),
    ).toBe(true);
  });

  it("allows correction of completed manual progress", () => {
    expect(
      canEditGrowthLearningProgress(permissions, {
        ...manual,
        status: "completed",
      }),
    ).toBe(true);
  });

  it("blocks abandoned learning", () => {
    expect(
      canEditGrowthLearningProgress(permissions, {
        ...manual,
        status: "abandoned",
      }),
    ).toBe(false);
  });

  it("blocks read-only access", () => {
    expect(
      canEditGrowthLearningProgress(readOnly, manual),
    ).toBe(false);
  });

  it("blocks missing progress permission", () => {
    expect(
      canEditGrowthLearningProgress(
        {
          canCollaborate: true,
          capabilities: ["children.manage"],
        },
        manual,
      ),
    ).toBe(false);
  });

  it("blocks exhausted versions", () => {
    expect(
      canEditGrowthLearningProgress(permissions, {
        ...manual,
        version: GROWTH_VALIDATION_LIMITS.maximumVersion,
      }),
    ).toBe(false);
  });
});

describe("Growth child lifecycle eligibility", () => {
  const learning = createGrowthLearningFixture();
  const path = createGrowthPathFixture();

  const checks = [
    canManageGrowthChildren,
    canProgressGrowthChildren,
  ];

  it.each(checks)(
    "blocks abandoned learning: %s",
    check => {
      expect(check(permissions, {
        ...learning,
        status: "abandoned",
      })).toBe(false);
    },
  );

  it.each(checks)(
    "permits completed learning: %s",
    check => {
      expect(check(permissions, {
        ...learning,
        status: "completed",
      })).toBe(true);
    },
  );

  it.each(checks)(
    "blocks completed paths: %s",
    check => {
      expect(check(permissions, {
        ...path,
        status: "completed",
      })).toBe(false);
    },
  );

  it.each(checks)(
    "blocks abandoned paths: %s",
    check => {
      expect(check(permissions, {
        ...path,
        status: "abandoned",
      })).toBe(false);
    },
  );

  it.each(checks)(
    "permits active paths: %s",
    check => {
      expect(check(permissions, {
        ...path,
        status: "active",
      })).toBe(true);
    },
  );

  it.each(checks)(
    "blocks read-only access: %s",
    check => {
      expect(check(readOnly, learning)).toBe(false);
      expect(check(readOnly, path)).toBe(false);
    },
  );

  it.each(checks)(
    "blocks exhausted parent versions: %s",
    check => {
      expect(check(permissions, {
        ...learning,
        version: GROWTH_VALIDATION_LIMITS.maximumVersion,
      })).toBe(false);

      expect(check(permissions, {
        ...path,
        version: GROWTH_VALIDATION_LIMITS.maximumVersion,
      })).toBe(false);
    },
  );

  it("keeps management and progress permissions separate", () => {
    const managementOnly = {
      canCollaborate: true,
      capabilities: ["children.manage"],
    };

    const progressOnly = {
      canCollaborate: true,
      capabilities: ["children.progress"],
    };

    expect(
      canManageGrowthChildren(managementOnly, learning),
    ).toBe(true);

    expect(
      canProgressGrowthChildren(managementOnly, learning),
    ).toBe(false);

    expect(
      canManageGrowthChildren(progressOnly, learning),
    ).toBe(false);

    expect(
      canProgressGrowthChildren(progressOnly, learning),
    ).toBe(true);
  });
});

describe("Growth workspace fingerprints", () => {
  const learning = createGrowthLearningFixture();

  it("is stable for equivalent content", () => {
    expect(
      getGrowthWorkspaceFingerprint(learning),
    ).toBe(
      getGrowthWorkspaceFingerprint({ ...learning }),
    );
  });

  it("detects parent version changes", () => {
    expect(
      getGrowthWorkspaceFingerprint(learning),
    ).not.toBe(
      getGrowthWorkspaceFingerprint({
        ...learning,
        version: learning.version + 1,
      }),
    );
  });

  it("detects lifecycle changes", () => {
    expect(
      getGrowthWorkspaceFingerprint(learning),
    ).not.toBe(
      getGrowthWorkspaceFingerprint({
        ...learning,
        status: "abandoned",
      }),
    );
  });
});
