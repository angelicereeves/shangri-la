import type {
  NotificationMarkAllResult,
} from "@/types/notifications/state";

import type {
  NotificationService,
} from "./notificationService";

import {
  NotificationClientError,
} from "./notificationClientError";

export const MAX_MARK_ALL_BATCHES = 20;

export async function markAllNotifications(
  service: Pick<
    NotificationService,
    "markAllReadBatch"
  >,
  options: {
    readonly signal?: AbortSignal;
    readonly cutoff?: string;
    readonly onProgress?: (
      changedCount: number,
    ) => void;
  } = {},
): Promise<NotificationMarkAllResult> {
  let cutoff = options.cutoff;

  let changedCount = 0;

  for (
    let batch = 0;
    batch < MAX_MARK_ALL_BATCHES;
    batch++
  ) {
    if (options.signal?.aborted) {
      throw new NotificationClientError(
        "REQUEST_ABORTED",
        "Notification operation cancelled.",
      );
    }

    const result =
      await service.markAllReadBatch(
        cutoff,
        {
          signal: options.signal,
        },
      );

    if (
      cutoff !== undefined &&
      result.cutoff !== cutoff
    ) {
      throw new NotificationClientError(
        "INVALID_RESPONSE",
        "Notification batch cutoff changed.",
      );
    }

    cutoff = result.cutoff;

    changedCount += result.changedCount;

    options.onProgress?.(changedCount);

    if (!result.hasMore) {
      return {
        changedCount,
        complete: true,
        cutoff,
      };
    }

    if (result.changedCount === 0) {
      throw new NotificationClientError(
        "INVALID_RESPONSE",
        "Notification operation made no progress.",
      );
    }
  }

  return {
    changedCount,
    complete: false,
    cutoff: cutoff ?? null,
  };
}
