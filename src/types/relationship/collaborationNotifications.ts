import type {
  RelationshipResourceReference,
} from "./resources";

import type {
  CollaborativeChangeSummary,
} from "./collaboration";

export interface CollaborativeOwnerNotification {
  readonly id: string;

  readonly type:
    "collaboration.resource.changed";

  readonly recipientUserId: string;
  readonly actorUserId: string;
  readonly connectionId: string;
  readonly mutationId: string;

  readonly resource:
    RelationshipResourceReference;

  readonly operation: string;

  readonly change:
    CollaborativeChangeSummary;

  readonly mandatory: true;

  readonly createdAt: string;
  readonly readAt: string | null;
}
