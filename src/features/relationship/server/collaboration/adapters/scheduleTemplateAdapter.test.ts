import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

import {
  scheduleTemplateMutationAdapters,
} from "./scheduleTemplateAdapter";

import {
  SCHEDULE_TEMPLATE_OPERATIONS,
} from "../../../shared/collaboration/scheduleTemplate";

describe("Schedule template mutation adapters", () => {
  it("provides five independent adapters", () => {
    expect(scheduleTemplateMutationAdapters)
      .toHaveLength(5);
  });

  it.each(
    Object.entries(SCHEDULE_TEMPLATE_OPERATIONS),
  )("registers the correct contract for %s", (
    operation,
    configuration,
  ) => {
    const adapter =
      scheduleTemplateMutationAdapters.find(
        (item) =>
          item.definition.operation === operation,
      );

    expect(adapter?.definition).toEqual({
      module: "schedule",
      resourceType: "template",
      operation,
      requiredCapability:
        configuration.capability,
    });
  });

  it.each(
    scheduleTemplateMutationAdapters,
  )("rejects unauthorized payload fields", (adapter) => {
    expect(() =>
      adapter.validatePayload({
        expectedVersion: 1,
        userId: "unauthorized-owner",
        archived: true,
      }),
    ).toThrow();
  });

  it("accepts valid metadata updates", () => {
    const adapter =
      scheduleTemplateMutationAdapters.find(
        (item) =>
          item.definition.operation ===
          "template.update",
      );

    expect(
      adapter?.validatePayload({
        expectedVersion: 1,
        changes: {
          name: "Updated template",
        },
      }),
    ).toEqual({
      expectedVersion: 1,
      changes: {
        name: "Updated template",
      },
    });
  });
});
