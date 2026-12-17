import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

import {
  canLeaveGrowthWorkspace,
} from "./useGrowthNavigationProtection";

describe("Growth navigation protection", () => {
  it("allows navigation from a clean workspace", () => {
    const confirm = vi.fn(() => false);

    expect(
      canLeaveGrowthWorkspace(false, false, confirm),
    ).toBe(true);

    expect(confirm).not.toHaveBeenCalled();
  });

  it("allows discarding an unsaved draft", () => {
    const confirm = vi.fn(() => true);

    expect(
      canLeaveGrowthWorkspace(true, false, confirm),
    ).toBe(true);

    expect(confirm).toHaveBeenCalledOnce();
  });

  it("preserves a draft when discard is declined", () => {
    const confirm = vi.fn(() => false);

    expect(
      canLeaveGrowthWorkspace(true, false, confirm),
    ).toBe(false);

    expect(confirm).toHaveBeenCalledOnce();
  });

  it.each([true, false])(
    "blocks unresolved operations when dirty is %s",
    (dirty) => {
      const confirm = vi.fn(() => true);

      expect(
        canLeaveGrowthWorkspace(dirty, true, confirm),
      ).toBe(false);

      expect(confirm).not.toHaveBeenCalled();
    },
  );
});
