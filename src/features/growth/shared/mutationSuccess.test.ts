import {
  describe,
  expect,
  it,
} from "vitest";

import type {
  GrowthOperationType,
} from "@/types/growth/operations";

import {
  getGrowthMutationSuccessMessage,
} from "./mutationSuccess";

describe("Growth mutation success messages", () => {
  it.each([
    ["learning.createItem", "Learning item created"],
    ["learning.updateItem", "Learning item updated"],
    ["learning.archiveItem", "Learning item archived"],
    ["learning.restoreItem", "Learning item restored"],
    ["learning.setProgress", "Learning progress updated"],
    ["learning.setProgressMode", "Tracking method updated"],
    ["learning.setStatus", "Learning status updated"],
    ["learning.createUnit", "Learning unit created"],
    ["learning.updateUnit", "Learning unit updated"],
    ["learning.archiveUnit", "Learning unit archived"],
    ["learning.restoreUnit", "Learning unit restored"],
  ] as const)(
    "provides a specific message for %s",
    (operation, expected) => {
      expect(
        getGrowthMutationSuccessMessage(operation),
      ).toBe(expected);
    },
  );

  it("provides a safe generic success message", () => {
    expect(
      getGrowthMutationSuccessMessage(
        "future.operation" as GrowthOperationType,
      ),
    ).toBe("Changes saved successfully");
  });
});
