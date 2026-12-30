import { describe, expect, it } from "vitest";

import {
  getScheduleAssignmentCollaborationEligibility,
} from "./scheduleAssignmentEligibility";

import type { ScheduleAssignment } from "@/types/schedule";

const referenceDate = "2026-12-30";

function assignment(
  startDate: string,
  endDate?: string,
  enabled = true,
): Pick<ScheduleAssignment, "enabled" | "recurrence"> {
  return {
    enabled,
    recurrence: {
      type: "daily",
      startDate,
      ...(endDate ? { endDate } : {}),
    },
  };
}

describe("Schedule assignment collaboration eligibility", () => {
  it("allows details and recurrence changes for future assignments", () => {
    expect(
      getScheduleAssignmentCollaborationEligibility(
        assignment("2026-12-31"),
        referenceDate,
      ),
    ).toEqual({
      detailsEditable: true,
      priorityEditable: true,
      recurrenceEditable: true,
      referenceDate,
    });
  });

  it.each([
    "2026-12-29",
    "2026-12-30",
  ])("allows only label changes for assignments starting %s", (startDate) => {
    expect(
      getScheduleAssignmentCollaborationEligibility(
        assignment(startDate),
        referenceDate,
      ),
    ).toEqual({
      detailsEditable: true,
      priorityEditable: false,
      recurrenceEditable: false,
      referenceDate,
    });
  });

  it("allows label changes on the final active date", () => {
    expect(
      getScheduleAssignmentCollaborationEligibility(
        assignment("2026-12-01", referenceDate),
        referenceDate,
      ),
    ).toMatchObject({
      detailsEditable: true,
      priorityEditable: false,
      recurrenceEditable: false,
    });
  });

  it("rejects editing expired assignments", () => {
    expect(
      getScheduleAssignmentCollaborationEligibility(
        assignment("2026-12-01", "2026-12-29"),
        referenceDate,
      ),
    ).toMatchObject({
      detailsEditable: false,
      priorityEditable: false,
      recurrenceEditable: false,
    });
  });

  it("rejects editing disabled assignments", () => {
    expect(
      getScheduleAssignmentCollaborationEligibility(
        assignment("2026-12-31", undefined, false),
        referenceDate,
      ),
    ).toMatchObject({
      detailsEditable: false,
      priorityEditable: false,
      recurrenceEditable: false,
    });
  });

  it("fails closed without an owner reference date", () => {
    expect(
      getScheduleAssignmentCollaborationEligibility(
        assignment("2026-12-31"),
        null,
      ),
    ).toEqual({
      detailsEditable: false,
      priorityEditable: false,
      recurrenceEditable: false,
      referenceDate: null,
    });
  });
});
