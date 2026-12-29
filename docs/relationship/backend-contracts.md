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

## Supported resource policy and operation matrix

Relationship resources are Schedule, Habits, Goals and Growth. Journal is intentionally absent from the resource registry and is private. It must not be supplied as a resource reference, discovered, retrieved, shared, mutated or mentioned in Relationship notifications.

Growth has verified read-only adapters for Skills, Learning items, Development paths, Interests, Development areas, Career directions and Career roles. The canonical Growth definitions describe possible collaborative capabilities, but production registration deliberately disables them: no Relationship adapter currently translates the declared payloads into the canonical Growth transaction context while also preserving Growth receipts, revisions and history in the same transaction. Growth collaborative mutation requests therefore fail closed as unsupported. This is an explicit unresolved contract, not unrestricted parity.

Verified collaborative operation families currently include:

| Module/resource | Capability | Registered operations | Protected by |
| --- | --- | --- | --- |
| Schedule / daily-record | `progress.edit` | `progress.update` | owner date, canonical record identity, schedule revision |
| Schedule / daily-record | `timing.edit` | `timing.update` | owner date, timing candidate, schedule revision |
| Schedule / template | `template.edit`, `activities.add`, `activities.edit`, `activities.remove`, `activities.reorder` | `template.update`, `activity.add`, `activity.update`, `activity.remove`, `activity.reorder` | template identity, owner library, dependency and activity bounds |
| Schedule / assignment | `assignment.edit`, `recurrence.edit` | `assignment.update`, `recurrence.update` | template membership, assignment identity, owner schedule |
| Habits / habit | `progress.edit` | `progress.update` | habit identity, date bounds, recurrence and progress state |
| Habits / habit | `history.edit` | `progress.correct` | immutable history identity and correction policy |
| Habits / habit | `configuration.edit` | `configuration.update` | canonical habit revision and protected lifecycle fields |
| Goals / goal | `progress.add` | `progress.add` | measurement, expected goal version and aggregate calculation |
| Goals / goal | `history.edit` | `progress.correct`, `progress.void`, `progress.restore` | progress record identity, expected versions and history |
| Goals / goal | `configuration.edit` | `configuration.update` | protected goal fields, expected goal version and calculations |
| Goals / goal | `children.manage` | milestone/action create/edit/reorder | parent membership, child identity and ordering |
| Goals / goal | `children.progress` | milestone/action transition | parent membership and lifecycle transition policy |
| Growth / skill | `configuration.edit` | none enabled | Disabled pending canonical transaction adapter |
| Growth / learning-item | `configuration.edit`, `progress.edit`, `children.manage`, `children.progress` | none enabled | Disabled pending canonical item/unit transaction adapter and aggregate/history contract |
| Growth / interest | `configuration.edit` | none enabled | Disabled pending canonical personal transaction adapter |
| Growth / development-area | `configuration.edit` | none enabled | Disabled pending canonical personal transaction adapter |
| Growth / career-direction | `configuration.edit` | none enabled | Disabled pending canonical career transaction adapter and history policy |
| Growth / career-role | `configuration.edit` | none enabled | Disabled pending canonical career transaction adapter and history policy |
| Growth / path | `configuration.edit`, `children.manage`, `children.progress` | none enabled | Disabled pending canonical path step, dependency and historical reconciliation adapter |

The capability names are the registry contract. Operation strings for Schedule template/assignment and Growth are not exposed to clients until their corresponding adapters are registered.

## API contract

The request body is JSON, strictly schema-validated, and limited to 128 KiB. Invalid JSON/content type, malformed identifiers, unknown fields, unsupported operations and unsupported capabilities return `400 VALIDATION_FAILED`. Authentication failures return `401 UNAUTHENTICATED`; authorization failures return `403 PERMISSION_DENIED`; unavailable items return `404 NOT_FOUND`; stale revisions and transaction conflicts return `409 CONFLICT`; oversized requests return `413 REQUEST_TOO_LARGE`; unexpected failures return `500 INTERNAL_ERROR` without persistence details.

Successful responses use `{ ok: true, data }`. Failures use `{ ok: false, error: { code, message } }`. Error messages are safe for display and do not expose raw Firestore exceptions.

## Pagination

Owner records, invitations, connections, shared-resource listings and outgoing grants use bounded limits and stable cursors. Cursors represent positions in a stable ordering; they are not authorization tokens. Consumers should retain the returned cursor and treat an unavailable or invalid cursor as a validation failure. Revoked and disconnected grants are excluded. Missing or archived canonical resources are excluded from recipient listings. Canonical integrity failures propagate as `INTEGRITY_ERROR` from the relevant validation operation. Owner discovery validates canonical parent summaries. Recipient listing validates complete shareable content. A corrupted lookahead resource does not necessarily invalidate an earlier page that has already been filled.

## Notifications

Relationship and collaborative notifications are owner-scoped, privacy-safe projections. A successful changed collaborative operation creates the owner notification, activity record and mutation receipt atomically. Failed notification preparation aborts the transaction; notification reads and read-state updates remain account-scoped.

## Frontend integration guidance

Use the shared loading, submission-lock, confirmation, toast and navigation-guard infrastructure already present in the application. Treat `VALIDATION_FAILED`, `PERMISSION_DENIED`, `CONFLICT`, `NOT_FOUND` and `INTERNAL_ERROR` as distinct states. Do not infer permissions from connection presence or client state; use server responses and the grant revision returned by the sharing contract.

## Unsupported and deferred behavior

Journal sharing is unsupported by policy. Growth collaborative mutations are unsupported in production until canonical Growth mutation services are adapted to the Relationship transaction contract. Resource deletion and other owner-only lifecycle actions remain owner operations. Shared and collaborative grant creation, update and explicit reshare now require complete shareable canonical content; associated-only grants require only the canonical summary. Revocation, disconnection and outgoing grant metadata remain available during canonical corruption. Retrieval remains fail-closed.
