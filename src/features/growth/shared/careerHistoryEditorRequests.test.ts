import { describe, expect, it } from "vitest";

import {
  createCareerHistoryDraft,
  getCareerHistoryCreation,
  isCareerHistoryDraftDirty,
  buildCreateCareerHistoryRequest,
} from "./careerHistoryEditorRequests";

describe("career history editor requests", () => {
  it("creates an experience without requiring employment dates", () => {
    const draft = createCareerHistoryDraft();

    draft.title = "Software developer";

    const result = buildCreateCareerHistoryRequest(draft);

    expect(result.success).toBe(true);
  });

  it("preserves year-only date precision", () => {
    const draft = createCareerHistoryDraft();

    draft.title = "Developer";
    draft.startDate = {
      precision: "year",
      value: "2022",
    };

    expect(getCareerHistoryCreation(draft).startDate)
      .toEqual({
        precision: "year",
        value: "2022",
      });
  });

  it("omits an end date for current experiences", () => {
    const draft = createCareerHistoryDraft();

    draft.title = "Developer";
    draft.isCurrent = true;
    draft.endDate = {
      precision: "year",
      value: "2025",
    };

    expect(getCareerHistoryCreation(draft).endDate)
      .toBeUndefined();

    expect(buildCreateCareerHistoryRequest(draft).success)
      .toBe(true);
  });

  it("rejects an experience ending before it starts", () => {
    const draft = createCareerHistoryDraft();

    draft.title = "Developer";
    draft.startDate = {
      precision: "year",
      value: "2025",
    };

    draft.endDate = {
      precision: "year",
      value: "2022",
    };

    expect(buildCreateCareerHistoryRequest(draft).success)
      .toBe(false);
  });

  it("rejects incomplete dates", () => {
    const draft = createCareerHistoryDraft();

    draft.title = "Developer";
    draft.startDate = {
      precision: "year",
      value: "20",
    };

    expect(buildCreateCareerHistoryRequest(draft).success)
      .toBe(false);
  });

  it("rejects an empty experience title", () => {
    const draft = createCareerHistoryDraft();

    draft.title = "   ";

    expect(buildCreateCareerHistoryRequest(draft).success)
      .toBe(false);
  });

  it("detects meaningful changes to a draft", () => {
    const initial = createCareerHistoryDraft();

    expect(
      isCareerHistoryDraftDirty(initial, {
        ...initial,
        title: "Developer",
      }),
    ).toBe(true);
  });

  it("does not treat association ordering as a change", () => {
    const initial = {
      ...createCareerHistoryDraft(),
      skillIds: ["skill-a", "skill-b"],
    };

    expect(
      isCareerHistoryDraftDirty(initial, {
        ...initial,
        skillIds: ["skill-b", "skill-a"],
      }),
    ).toBe(false);
  });
});
