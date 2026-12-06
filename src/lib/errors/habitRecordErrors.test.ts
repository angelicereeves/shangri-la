import { describe, expect, it } from "vitest";

import {
  HabitRecordIntegrityError,
} from "./habitRecordErrors";

import {
  HabitRecordIntegrityError as LegacyHabitRecordIntegrityError,
  HabitRecordConflictError,
  HabitRecordEligibilityError,
} from "@/features/habits/utils/records";

describe("HabitRecordIntegrityError", () => {
  it("extends the native Error class", () => {
    const error = new HabitRecordIntegrityError(
      "Invalid record."
    );

    expect(error).toBeInstanceOf(Error);
  });

  it("preserves the error name", () => {
    const error = new HabitRecordIntegrityError(
      "Invalid record."
    );

    expect(error.name).toBe(
      "HabitRecordIntegrityError"
    );
  });

  it("preserves the supplied message exactly", () => {
    const message = "The record belongs to another habit.";

    const error = new HabitRecordIntegrityError(
      message
    );

    expect(error.message).toBe(message);
  });

  it("preserves the native error stack", () => {
    const error = new HabitRecordIntegrityError(
      "Invalid record."
    );

    expect(typeof error.stack).toBe("string");
  });

  it("preserves the existing exported class identity", () => {
    expect(LegacyHabitRecordIntegrityError).toBe(
      HabitRecordIntegrityError
    );
  });

  it("recognizes shared errors through the legacy export", () => {
    const error = new HabitRecordIntegrityError(
      "Invalid identity."
    );

    expect(error).toBeInstanceOf(
      LegacyHabitRecordIntegrityError
    );
  });

  it("recognizes legacy errors through the shared export", () => {
    const error = new LegacyHabitRecordIntegrityError(
      "Invalid ownership."
    );

    expect(error).toBeInstanceOf(
      HabitRecordIntegrityError
    );
  });

  it("does not classify integrity errors as conflicts", () => {
    const error = new HabitRecordIntegrityError(
      "Invalid identity."
    );

    expect(error).not.toBeInstanceOf(
      HabitRecordConflictError
    );
  });

  it("does not classify conflicts as integrity errors", () => {
    const error = new HabitRecordConflictError();

    expect(error).not.toBeInstanceOf(
      HabitRecordIntegrityError
    );
  });

  it("does not classify integrity errors as eligibility errors", () => {
    const error = new HabitRecordIntegrityError(
      "Invalid identity."
    );

    expect(error).not.toBeInstanceOf(
      HabitRecordEligibilityError
    );
  });

  it("does not classify eligibility errors as integrity errors", () => {
    const error = new HabitRecordEligibilityError(
      "2026-12-05",
      "paused"
    );

    expect(error).not.toBeInstanceOf(
      HabitRecordIntegrityError
    );
  });

  it("does not classify ordinary errors as integrity errors", () => {
    expect(
      new Error("Invalid record.")
    ).not.toBeInstanceOf(
      HabitRecordIntegrityError
    );
  });
});