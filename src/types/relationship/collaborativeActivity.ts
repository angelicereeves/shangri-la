import type {
  RelationshipResourceReference,
} from "./resources";

import type {
  CollaborativeChangeSummary,
} from "./collaboration";

export interface CollaborativeActivityRecord {
  readonly id: string;

  readonly mutationId: string;
  readonly receiptId: string;
  readonly notificationId: string;

  readonly actorUserId: string;
  readonly ownerUserId: string;

  readonly connectionId: string;
  readonly grantId: string;
  readonly grantRevision: number;

  readonly resource:
    RelationshipResourceReference;

  readonly operation: string;
  readonly capability: string;

  readonly change:
    CollaborativeChangeSummary;

  readonly occurredAt: string;
}
