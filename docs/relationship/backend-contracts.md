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

Growth supports associated and shared access for all seven registered resource types. Skills, Interests, Development Areas, Career Directions and Career Roles additionally support collaborative presentation editing through the explicitly registered `configuration.edit` capability and `configuration.update` operation. The canonical Growth mutation service runs within the Relationship transaction boundary, preserving canonical versioning, protected fields, Growth operation receipts, Relationship receipts, collaborative activity and owner notifications. Collaboration remains disabled for Learning items and Development Paths until their hierarchy, progress, aggregate and history adapters are implemented and verified.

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
| Growth / skill | `configuration.edit` | `configuration.update` | canonical Skill identity, expected version, title and description allowlist, protected fields, atomic Growth and Relationship receipts |
| Growth / learning-item | `configuration.edit`, `progress.edit`, `children.manage`, `children.progress` | none enabled | Disabled pending an explicit operation mapping: item presentation fields, manual progress/status/mode, unit lifecycle/order/status, and aggregate/history side effects must be selected before adapter scopes can be authorized |
| Growth / interest | `configuration.edit` | `configuration.update` | canonical Interest identity, expected version and title/description allowlist |
| Growth / development-area | `configuration.edit` | `configuration.update` | canonical Development Area identity, expected version and title/description allowlist |
| Growth / career-direction | `configuration.edit` | `configuration.update` | canonical Career Direction identity, expected version and title/description allowlist |
| Growth / career-role | `configuration.edit` | `configuration.update` | canonical Career Role identity, expected version and title/description allowlist |
| Growth / path | `configuration.edit`, `children.manage`, `children.progress` | none enabled | Disabled pending an explicit operation mapping: path presentation/lifecycle, step create/edit/archive/restore/reorder/dependencies/status and aggregate/history side effects must be selected before adapter scopes can be authorized |

The capability names are the registry contract. Clients must use production registry capabilities rather than infer availability from canonical policy definitions. Only registered operations are available.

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

Journal sharing is unsupported by policy. Growth collaboration is currently limited to title and description updates for Skill, Interest, Development Area, Career Direction and Career Role. Proficiency, assessments, dependencies, organization, tags, favorites, ownership, lifecycle, Learning hierarchy/progress and Path hierarchy/progress remain owner-controlled. Collaboration for Learning items and Development Paths remains unsupported until product owners select the exact canonical operations for each declared capability. Resource deletion and other owner-only lifecycle actions remain owner operations. Shared and collaborative grant creation, update and explicit reshare now require complete shareable canonical content; associated-only grants require only the canonical summary. Revocation, disconnection and outgoing grant metadata remain available during canonical corruption. Retrieval remains fail-closed.
