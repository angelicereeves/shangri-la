/**
 * Canonical account identity for relationship operations.
 *
 * Account identity is independent of editable profile
 * information and must originate from trusted authentication.
 */
export interface RelationshipAccountIdentity {
  readonly userId: string;
  readonly emailVerified: boolean;
  readonly disabled: boolean;
}

/**
 * Restricted profile representation for authorized
 * relationship connections.
 *
 * Private account information must not be included.
 */
export interface RelationshipConnectionProfile {
  readonly userId: string;
  readonly displayName: string;
}

/**
 * Identifies the authenticated actor performing
 * a relationship operation.
 */
export interface RelationshipActor {
  readonly userId: string;
}
