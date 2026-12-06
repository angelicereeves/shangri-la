import { beforeEach, describe, expect, it, vi } from "vitest";

import { getHabitDeletionGeneration } from "@/services/habitConsistencyService";

import { withStableHabitDeletionGeneration } from "./withStableHabitDeletionGeneration";

vi.mock("@/services/habitConsistencyService", () => ({
  getHabitDeletionGeneration: vi.fn(),
}));

const readGeneration = vi.mocked(getHabitDeletionGeneration);
const userId = "user-1";

beforeEach(() => {
  readGeneration.mockReset();
});

describe("withStableHabitDeletionGeneration", () => {
  it("discards a result when deletion overlaps the read", async () => {
    let generation = 0;

    readGeneration.mockImplementation(async () => generation);

    const load = vi
      .fn<() => Promise<string[]>>()
      .mockImplementationOnce(async () => {
        generation += 1;
        return ["kept-habit", "deleted-habit"];
      })
      .mockResolvedValueOnce(["kept-habit"]);

    const { signal } = new AbortController();

    await expect(
      withStableHabitDeletionGeneration(userId, signal, load)
    ).resolves.toEqual(["kept-habit"]);

    expect(load).toHaveBeenCalledTimes(2);
    expect(readGeneration).toHaveBeenCalledTimes(4);
    expect(readGeneration).toHaveBeenCalledWith(userId, { signal });
  });

  it("retries a failed read if the deletion generation changed", async () => {
    readGeneration
      .mockResolvedValueOnce(0)
      .mockResolvedValue(1);

    const load = vi
      .fn<() => Promise<string[]>>()
      .mockRejectedValueOnce(new Error("Revision disappeared"))
      .mockResolvedValueOnce([]);

    await expect(
      withStableHabitDeletionGeneration(
        userId,
        new AbortController().signal,
        load
      )
    ).resolves.toEqual([]);

    expect(load).toHaveBeenCalledTimes(2);
  });

  it("preserves the original error if the generation stayed stable", async () => {
    readGeneration.mockResolvedValue(0);

    const error = new Error("Revision read failed");
    const load = vi.fn().mockRejectedValue(error);

    await expect(
      withStableHabitDeletionGeneration(
        userId,
        new AbortController().signal,
        load
      )
    ).rejects.toBe(error);

    expect(load).toHaveBeenCalledTimes(1);
  });

  it("stops after three attempts if deletion keeps changing the generation", async () => {
    let generation = 0;

    readGeneration.mockImplementation(async () => generation);

    const load = vi.fn(async () => {
      generation += 1;
      return ["stale-habit"];
    });

    await expect(
      withStableHabitDeletionGeneration(
        userId,
        new AbortController().signal,
        load
      )
    ).rejects.toThrow("Habits changed during retrieval. Please try again.");

    expect(load).toHaveBeenCalledTimes(3);
    expect(readGeneration).toHaveBeenCalledTimes(6);
  });
});