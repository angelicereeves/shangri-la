import "server-only";

import {
  introducesRetiredLibraryLink,
  scheduleLibraryApprovalRequestSchema,
  scheduleLibraryLists,
  type ScheduleLibraryApprovalRequest,
} from "@/lib/validation/scheduleLibraryWrites";

import {
  RelationshipDomainError,
} from "../../../shared/relationshipError";

export function assertCollaborativeScheduleLibraryTransition(
  collection: ScheduleLibraryApprovalRequest["collection"],
  id: string,
  previous: object,
  next: object,
): void {
  const previousRequest =
    scheduleLibraryApprovalRequestSchema.safeParse({
      collection,
      id,
      lists: scheduleLibraryLists(
        collection,
        previous,
      ),
    });

  if (!previousRequest.success) {
    throw new RelationshipDomainError(
      "INTEGRITY_ERROR",
      "Invalid stored Schedule activity collection.",
    );
  }

  const nextRequest =
    scheduleLibraryApprovalRequestSchema.safeParse({
      collection,
      id,
      lists: scheduleLibraryLists(
        collection,
        next,
      ),
    });

  if (!nextRequest.success) {
    throw new RelationshipDomainError(
      "CONFLICT",
      "Invalid proposed Schedule activity collection.",
    );
  }

  if (
    introducesRetiredLibraryLink(
      nextRequest.data,
      previousRequest.data,
    )
  ) {
    throw new RelationshipDomainError(
      "CONFLICT",
      "Retired Library links cannot be introduced.",
    );
  }
}
