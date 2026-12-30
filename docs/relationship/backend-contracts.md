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

Growth supports associated and shared access for all seven registered resource types. Skills, Interests, Development Areas, Career Directions and Career Roles support collaborative presentation editing. Learning items additionally expose restricted presentation, manual progress, unit management and unit progress operations; Development Paths expose restricted presentation, step management/reordering and step progress operations. All enabled mutations run through canonical Growth services within the Relationship transaction boundary, preserving canonical versioning, protected fields, Growth operation receipts, Relationship receipts, collaborative activity and owner notifications.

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
| Growth / learning-item | `configuration.edit`, `progress.edit`, `children.manage`, `children.progress` | all four enabled | Presentation title/description, canonical manual progress, unit create/edit/order and canonical unit status transitions; protected item fields, lifecycle/mode, notes and associations remain owner-controlled |
| Growth / interest | `configuration.edit` | `configuration.update` | canonical Interest identity, expected version and title/description allowlist |
| Growth / development-area | `configuration.edit` | `configuration.update` | canonical Development Area identity, expected version and title/description allowlist |
| Growth / career-direction | `configuration.edit` | `configuration.update` | canonical Career Direction identity, expected version and title/description allowlist |
| Growth / career-role | `configuration.edit` | `configuration.update` | canonical Career Role identity, expected version and title/description allowlist |
| Growth / path | `configuration.edit`, `children.manage`, `children.progress` | all three enabled | Presentation title/description, step create/edit/reorder and canonical step status transitions; lifecycle, dependencies, associations, notes and direct aggregate/history edits remain owner-controlled |

### Learning and Development Path request payloads

These are the exact payloads accepted by the registered operations. All version fields are positive integers. Unknown fields are rejected.

- `growth / learning-item / configuration.update`: `{ expectedVersion, updates: { title?, description? } }`.
- `growth / learning-item / progress.update`: `{ expectedVersion, progressBasisPoints }`, where progress is `0..10000`.
- `growth / learning-item / children.create`: `{ learningItemId, title, description? }`; the server assigns the unit ID and order.
- `growth / learning-item / children.update`: `{ entityId, expectedVersion, changes: { title?, description?, order? } }`.
- `growth / learning-item / children.progress`: `{ entityId, expectedVersion, status }`, where status is `not-started`, `in-progress` or `completed`.
- `growth / path / configuration.update`: `{ expectedVersion, updates: { title?, description? } }`.
- `growth / path / children.create`: `{ pathId, expectedPathVersion, title, description? }`; the server assigns the step ID and append order.
- `growth / path / children.update`: `{ entityId, expectedVersion, pathId, expectedPathVersion, changes: { title?, description? } }`.
- `growth / path / children.reorder`: `{ entityId, expectedVersion, pathId, expectedPathVersion, order }`.
- `growth / path / children.progress`: `{ entityId, expectedVersion, pathId, expectedPathVersion, status }`.

Learning child operations are bound to the Learning resource in the grant. Path child operations are likewise bound to the shared Path; a caller cannot name a child or parent from another resource owned by the same account.

### Direct integration verification matrix

The direct emulator-backed coverage is implemented in `growthLearningPathCollaboration.integration.ts`. Each row below has a successful production-registry execution plus authorization, canonical persistence, and artifact assertions. Atomic rollback/recovery and concurrent version contention are covered by representative Learning and Path cases in the same suite.

| Operation | Capability | Direct success | Authorization/protected state | Persistence/artifacts |
| --- | --- | --- | --- | --- |
| Learning `configuration.update` | `configuration.edit` | Yes | Yes | Parent, Growth receipt, Relationship receipt, notification, activity |
| Learning `progress.update` | `progress.edit` | Yes | Yes | Parent progress/history and all receipts/effects |
| Learning `children.create` | `children.manage` | Yes | Yes, including cross-parent rejection | Parent aggregate, unit, history and all receipts/effects |
| Learning `children.update` | `children.manage` | Yes | Yes, private fields preserved | Unit, parent integrity and all receipts/effects |
| Learning `children.progress` | `children.progress` | Yes | Yes, aggregate/history verified | Unit status, parent aggregate/history and all receipts/effects |
| Path `configuration.update` | `configuration.edit` | Yes | Yes | Parent and all receipts/effects |
| Path `children.create` | `children.manage` | Yes | Yes, cross-path and caller `order` rejection | Canonical append order, parent/history and all receipts/effects |
| Path `children.update` | `children.manage` | Yes | Yes, dependencies protected | Step, parent integrity and all receipts/effects |
| Path `children.reorder` | `children.manage` | Yes | Yes, canonical ordering | Step siblings, parent/history and all receipts/effects |
| Path `children.progress` | `children.progress` | Yes | Yes, lifecycle/dependency policy enforced | Step, parent aggregate/history and all receipts/effects |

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

Journal sharing is unsupported by policy. Growth collaboration is restricted to the registered capability subsets above. Proficiency, assessments, dependencies, organization, tags, favorites, ownership, lifecycle, private writing, and direct aggregate/history edits remain owner-controlled. Resource deletion and other owner-only lifecycle actions remain owner operations. Shared and collaborative grant creation, update and explicit reshare require complete shareable canonical content; associated-only grants require only the canonical summary. Revocation, disconnection and outgoing grant metadata remain available during canonical corruption. Retrieval remains fail-closed.
