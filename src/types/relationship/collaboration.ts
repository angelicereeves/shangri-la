import type {
  RelationshipResourceReference,
} from "./resources";

import type {
  SharedResourceValue,
} from "./sharedResources";

export interface CollaborativeMutationRequest {
  readonly mutationId: string;
  readonly grantId: string;
  readonly expectedGrantRevision: number;

  readonly resource:
    RelationshipResourceReference;

  readonly operation: string;

  readonly payload: {
    readonly [key: string]: SharedResourceValue;
  };
}

export interface CollaborativeMutationContext {
  readonly mutationId: string;
  readonly actorUserId: string;
  readonly ownerUserId: string;
  readonly connectionId: string;
  readonly grantId: string;
  readonly grantRevision: number;

  readonly resource:
    RelationshipResourceReference;

  readonly operation: string;
  readonly capability: string;
  readonly occurredAt: string;
}

export interface CollaborativeMutationResult {
  readonly mutationId: string;

  readonly resource:
    RelationshipResourceReference;

  readonly operation: string;
  readonly changed: boolean;
  readonly completedAt: string;

  readonly notificationId: string | null;
}

export interface CollaborativeChangeSummary {
  readonly actionLabel: string;
  readonly resourceTitle: string;
  readonly changedFields: readonly string[];
}

export interface CollaborativeMutationOutcome {
  readonly changed: boolean;

  readonly change:
    CollaborativeChangeSummary | null;
}
