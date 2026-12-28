import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

import type {
  NotificationService,
} from "./notificationService";

import {
  markAllNotifications,
  MAX_MARK_ALL_BATCHES,
} from "./markAllNotifications";

const cutoff =
  "2026-12-28T12:00:00.000Z";

function fixture() {
  const markAllReadBatch =
    vi.fn<
      NotificationService["markAllReadBatch"]
    >();

  return {
    markAllReadBatch,
    service: { markAllReadBatch },
  };
}

describe("mark all notification orchestration", () => {
  it("completes a single batch", async () => {
    const test = fixture();

    test.markAllReadBatch.mockResolvedValue({
      changedCount: 5,
      hasMore: false,
      cutoff,
    });

    await expect(
      markAllNotifications(test.service),
    ).resolves.toEqual({
      changedCount: 5,
      complete: true,
      cutoff,
    });
  });

  it("preserves the original cutoff across batches", async () => {
    const test = fixture();

    test.markAllReadBatch
      .mockResolvedValueOnce({
        changedCount: 100,
        hasMore: true,
        cutoff,
      })
      .mockResolvedValueOnce({
        changedCount: 20,
        hasMore: false,
        cutoff,
      });

    await expect(
      markAllNotifications(test.service),
    ).resolves.toEqual({
      changedCount: 120,
      complete: true,
      cutoff,
    });

    expect(test.markAllReadBatch)
      .toHaveBeenNthCalledWith(
        1,
        undefined,
        expect.any(Object),
      );

    expect(test.markAllReadBatch)
      .toHaveBeenNthCalledWith(
        2,
        cutoff,
        expect.any(Object),
      );
  });

  it("reports cumulative progress", async () => {
    const test = fixture();
    const onProgress = vi.fn();

    test.markAllReadBatch
      .mockResolvedValueOnce({
        changedCount: 100,
        hasMore: true,
        cutoff,
      })
      .mockResolvedValueOnce({
        changedCount: 30,
        hasMore: false,
        cutoff,
      });

    await markAllNotifications(
      test.service,
      { onProgress },
    );

    expect(onProgress)
      .toHaveBeenNthCalledWith(1, 100);

    expect(onProgress)
      .toHaveBeenNthCalledWith(2, 130);
  });

  it("bounds the maximum number of batches", async () => {
    const test = fixture();

    test.markAllReadBatch.mockResolvedValue({
      changedCount: 100,
      hasMore: true,
      cutoff,
    });

    await expect(
      markAllNotifications(test.service),
    ).resolves.toEqual({
      changedCount:
        MAX_MARK_ALL_BATCHES * 100,
      complete: false,
      cutoff,
    });

    expect(test.markAllReadBatch)
      .toHaveBeenCalledTimes(
        MAX_MARK_ALL_BATCHES,
      );
  });

  it("rejects batches that make no progress", async () => {
    const test = fixture();

    test.markAllReadBatch.mockResolvedValue({
      changedCount: 0,
      hasMore: true,
      cutoff,
    });

    await expect(
      markAllNotifications(test.service),
    ).rejects.toMatchObject({
      code: "INVALID_RESPONSE",
    });
  });

  it("rejects inconsistent batch cutoffs", async () => {
    const test = fixture();

    test.markAllReadBatch.mockResolvedValue({
      changedCount: 1,
      hasMore: false,
      cutoff,
    });

    await expect(
      markAllNotifications(
        test.service,
        {
          cutoff:
            "2026-12-28T11:00:00.000Z",
        },
      ),
    ).rejects.toMatchObject({
      code: "INVALID_RESPONSE",
    });
  });

  it("supports resuming an incomplete operation", async () => {
    const test = fixture();

    test.markAllReadBatch.mockResolvedValue({
      changedCount: 10,
      hasMore: false,
      cutoff,
    });

    await markAllNotifications(
      test.service,
      { cutoff },
    );

    expect(test.markAllReadBatch)
      .toHaveBeenCalledWith(
        cutoff,
        expect.any(Object),
      );
  });

  it("rejects cancelled operations", async () => {
    const test = fixture();

    const controller =
      new AbortController();

    controller.abort();

    await expect(
      markAllNotifications(
        test.service,
        {
          signal: controller.signal,
        },
      ),
    ).rejects.toMatchObject({
      code: "REQUEST_ABORTED",
    });

    expect(test.markAllReadBatch)
      .not.toHaveBeenCalled();
  });
});
