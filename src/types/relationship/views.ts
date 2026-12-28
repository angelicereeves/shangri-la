import type {
  RelationshipConnectionProfile,
} from "./identity";

import type {
  InvitationMethod,
  InvitationStatus,
} from "./invitations";

import type {
  ConnectionStatus,
} from "./connections";

export interface RelationshipInvitationView {
  readonly id: string;

  readonly direction: "incoming" | "outgoing";

  readonly participant:
    RelationshipConnectionProfile | null;

  readonly relationshipId: string | null;

  readonly method: InvitationMethod;
  readonly status: InvitationStatus;

  readonly connectionId: string | null;

  readonly createdAt: string;
  readonly expiresAt: string;
  readonly resolvedAt: string | null;
}

export interface RelationshipConnectionView {
  readonly id: string;

  readonly participant:
    RelationshipConnectionProfile | null;

  readonly status: ConnectionStatus;

  readonly connectedAt: string;
  readonly disconnectedAt: string | null;

  readonly disconnectedBy:
    "self" | "other" | null;
}

export interface RelationshipPage<T> {
  readonly items: readonly T[];
  readonly nextCursor: string | null;
}
