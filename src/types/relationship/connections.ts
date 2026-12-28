export const RELATIONSHIP_CATEGORIES = [
  "romantic",
  "family",
  "friendship",
  "professional",
  "mentorship",
  "custom",
] as const;

export type RelationshipCategory =
  (typeof RELATIONSHIP_CATEGORIES)[number];

export const RELATIONSHIP_RECORD_STATUSES = [
  "active",
  "archived",
] as const;

export type RelationshipRecordStatus =
  (typeof RELATIONSHIP_RECORD_STATUSES)[number];

export const CONNECTION_STATUSES = [
  "connected",
  "disconnected",
] as const;

export type ConnectionStatus =
  (typeof CONNECTION_STATUSES)[number];

export interface RelationshipImportantDate {
  readonly id: string;
  readonly label: string;
  readonly date: string;
  readonly repeatsAnnually: boolean;
}

/**
 * Private, owner-controlled representation of a relationship.
 *
 * This record does not authorize cross-account access.
 */
export interface RelationshipRecord {
  readonly id: string;
  readonly ownerUserId: string;

  readonly name: string;
  readonly category: RelationshipCategory;
  readonly customCategory: string | null;
  readonly description: string | null;

  readonly color: string | null;
  readonly icon: string | null;

  readonly startDate: string | null;
  readonly importantDates: readonly RelationshipImportantDate[];
  readonly privateNotes: string | null;

  readonly connectionId: string | null;
  readonly status: RelationshipRecordStatus;

  readonly createdAt: string;
  readonly updatedAt: string;
  readonly archivedAt: string | null;
}

/**
 * Authoritative mutual account connection.
 *
 * Each connection represents one consent lifecycle.
 * Reconnecting creates a new connection identifier.
 */
export interface RelationshipConnection {
  readonly id: string;
  readonly participantUserIds: readonly [string, string];

  readonly initiatedByUserId: string;
  readonly acceptedByUserId: string;

  readonly invitationId: string;

  readonly status: ConnectionStatus;

  readonly connectedAt: string;
  readonly updatedAt: string;

  readonly disconnectedAt: string | null;
  readonly disconnectedByUserId: string | null;
}

/**
 * Mutable private relationship presentation.
 *
 * Ownership, connection identity and lifecycle metadata
 * are intentionally excluded.
 */
export type RelationshipPresentation = Pick<
  RelationshipRecord,
  | "name"
  | "category"
  | "customCategory"
  | "description"
  | "color"
  | "icon"
  | "startDate"
  | "importantDates"
  | "privateNotes"
>;
