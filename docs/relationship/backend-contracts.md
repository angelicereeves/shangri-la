# Relationship backend contracts

This document describes the verified server-side Relationship boundary for frontend integration. It does not define or implement frontend components.

## Architecture

`POST /api/relationship` is the authenticated entry point for relationship records, invitations, connection codes and connection lifecycle operations. Server-only services own identity resolution, Firestore transactions, validation, resource discovery, grants, access checks, notifications and collaborative mutation receipts.

Collaborative mutations use the same transaction for authorization, canonical reads, canonical writes, activity, owner notification and the actor-scoped idempotency receipt. The caller supplies an operation and expected grant revision; the operation registry, rather than the caller, determines the required capability.

## Lifecycle and access

- Invitations require mutual consent before a connection exists.
- A connection does not grant resource access.
- Sharing is per resource and per grant, with `associated`, `shared` and `collaborative` modes.
- Collaborative grants require explicit capabilities and an expected grant revision.
- Revocation, disconnection, archive state and canonical integrity are checked server-side at retrieval and mutation time.
- Reconnection does not reactivate obsolete grants.
- Mutation receipts make repeated mutation IDs idempotent and reject conflicting replays.

## Supported resource policy

Relationship resources are Schedule, Habits, Goals and Growth. Journal is intentionally absent from the resource registry and is private. It must not be supplied as a resource reference, discovered, retrieved, shared, mutated or mentioned in Relationship notifications.

Growth has verified read-only adapters for Skills, Learning items, Development paths, Interests, Development areas, Career directions and Career roles. The canonical Growth definitions describe possible collaborative capabilities, but production registration deliberately disables them until corresponding transaction-safe collaborative adapters exist. Consequently, Growth collaborative mutation requests currently fail closed as unsupported; unrestricted parity is not enabled.

Verified collaborative operation families currently include:

- Schedule: daily-record progress and timing, template operations, and assignment operations.
- Habits: progress/correction and configuration operations.
- Goals: progress add/correct/void/restore, configuration, and milestone/action child operations.

## API contract

The request body is JSON, strictly schema-validated, and limited to 128 KiB. Invalid JSON/content type, malformed identifiers, unknown fields, unsupported operations and unsupported capabilities return `400 VALIDATION_FAILED`. Authentication failures return `401 UNAUTHENTICATED`; authorization failures return `403 PERMISSION_DENIED`; unavailable items return `404 NOT_FOUND`; stale revisions and transaction conflicts return `409 CONFLICT`; oversized requests return `413 REQUEST_TOO_LARGE`; unexpected failures return `500 INTERNAL_ERROR` without persistence details.

Successful responses use `{ ok: true, data }`. Failures use `{ ok: false, error: { code, message } }`. Error messages are safe for display and do not expose raw Firestore exceptions.

## Pagination

Owner records, invitations, connections, shared-resource listings and outgoing grants use bounded limits and stable cursors. Consumers should retain the returned cursor and treat an unavailable or invalid cursor as a validation failure. Results are authorization-filtered and omit corrupted, revoked, disconnected, archived or unavailable content rather than exposing private fields.

## Notifications

Relationship and collaborative notifications are owner-scoped, privacy-safe projections. A successful changed collaborative operation creates the owner notification, activity record and mutation receipt atomically. Failed notification preparation aborts the transaction; notification reads and read-state updates remain account-scoped.

## Frontend integration guidance

Use the shared loading, submission-lock, confirmation, toast and navigation-guard infrastructure already present in the application. Treat `VALIDATION_FAILED`, `PERMISSION_DENIED`, `CONFLICT`, `NOT_FOUND` and `INTERNAL_ERROR` as distinct states. Do not infer permissions from connection presence or client state; use server responses and the grant revision returned by the sharing contract.

## Unsupported and deferred behavior

Journal sharing is unsupported by policy. Growth collaborative mutations are unsupported in production until canonical Growth mutation services are adapted to the Relationship transaction contract. Resource deletion and other owner-only lifecycle actions remain owner operations. Product decisions still needed include whether resharing should require complete nested content or only a valid canonical parent summary; current retrieval remains fail-closed.
