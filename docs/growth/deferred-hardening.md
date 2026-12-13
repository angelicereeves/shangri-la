# Growth Module — Deferred Hardening Register

## Purpose

This document tracks additional hardening, integration verification,
security review, and regression coverage required before the Growth
module is considered production-ready.

Deferred items do not replace essential functional verification during
implementation. Known functional or data-integrity defects must be
resolved rather than deferred.

This register will be expanded throughout Growth development and used
during the comprehensive Codex hardening review.

## 1. Organization transaction infrastructure

### GROWTH-H001 — Transaction retry coverage

Expand verification of:

- Server-generated entity identifier stability across transaction retries.
- Stable mutation timestamps across retries.
- Receipt consistency following aborted transaction attempts.
- Commit-time failures after entity and reservation writes are staged.
- Complete rollback of entity, reservation, and receipt changes.
- Concurrent execution involving overlapping organization operations.

Status: Deferred comprehensive hardening.

### GROWTH-H002 — Reservation consumption within a transaction

Review repeated consumption of the same authoritative reservation
loading result within a single transaction.

Verify:

- Repeated acquisition attempts.
- Repeated release attempts.
- Multiple transfers involving the same reservation.
- Acquisition and release combinations.
- Transfer and release combinations.
- Whether additional consumption tracking is warranted.

Existing provenance protections establish transaction-context ownership
but do not independently enforce single consumption.

Status: Deferred comprehensive hardening.

### GROWTH-H003 — Reservation provenance boundary

Expand adversarial coverage of:

- Fabricated loading results.
- Copied or reconstructed loading results.
- Cross-user loading results.
- Cross-transaction loading results.
- Stale loading results from previous retry attempts.
- Modified reference objects.
- Modified loading contexts.
- Malformed runtime inputs.

Existing tests verify the primary provenance requirements.
Additional exhaustive negative coverage is deferred.

Status: Deferred comprehensive hardening.

## 2. Organization reservation integrity

### GROWTH-H004 — Authoritative holder integration

Add dedicated real-Firestore integration coverage for reservation
holder resolution and mutation preparation.

Cover all four organization entity kinds:

- Domains.
- Categories.
- Subcategories.
- Tags.

Verify:

- Legitimate active holders.
- Legitimate archived holders.
- Holders with archived ancestors.
- Missing holder documents.
- Invalid holder documents.
- Incorrect holder ownership.
- Incorrect normalized names.
- Incorrect parent scopes.
- Missing or invalid ancestors.
- Legitimate naming conflicts versus integrity failures.

Existing holder and preparation unit tests use mocked document reads
or mocked holder resolution.

Status: Required during handler integration.

### GROWTH-H005 — Authoritative entity provenance

Reservation ownership preparation assumes that the supplied stored
entity was loaded authoritatively within the current transaction.

Verify that every organization mutation handler:

- Loads its target through the authoritative document loader.
- Uses the same transaction context throughout preparation.
- Never substitutes client-provided entity data.
- Never substitutes an edited candidate for the stored source.
- Never reuses stored entities from earlier transaction attempts.
- Verifies reservation ownership before staging writes.

Evaluate whether stronger type-level or runtime provenance
enforcement is warranted.

Status: Required during handler implementation and integration.

### GROWTH-H006 — Reservation preparation enforcement

Verify that concrete mutation handlers cannot accidentally bypass
reservation holder validation by directly using low-level reservation
mutation primitives.

Review whether the preparation and write-staging interfaces should
be further consolidated after all handlers are implemented.

Status: Required during handler implementation and hardening.

## 3. Organization lifecycle and hierarchy

### GROWTH-H007 — Hierarchy availability enforcement

Verify consistent enforcement of hierarchy availability across:

- Entity creation.
- Entity editing.
- Entity movement.
- Entity reordering.
- Archive operations.
- Restore operations.
- Reference selection.
- Existing historical associations.

Verify that effective availability is derived from the hierarchy
without rewriting descendant archive metadata.

Status: Required during handler implementation and integration.

### GROWTH-H008 — Archived reservation retention

Verify that:

- Archived entities retain their name reservations.
- Descendants of archived ancestors retain their reservations.
- Restore operations verify existing ownership.
- Restore operations do not reacquire existing reservations.
- Capitalization-only renames preserve reservation identity.
- Non-identity edits preserve reservation documents.
- Reordering preserves reservation documents.
- Failed operations leave reservations unchanged.
- Receipt replay does not repeat reservation mutations.

Status: Required during handler integration.

### GROWTH-H009 — Movement and restoration policy

Finalize lifecycle policy before implementing movement and restoration
handlers.

Verify behavior for:

- Moving individually archived entities.
- Moving active entities out of archived ancestor hierarchies.
- Moving entities into unavailable destinations.
- Moving entities to their existing parent.
- Restoring entities with archived ancestors.
- Archiving entities with archived ancestors.
- Reordering unavailable entities.

Status: Policy decisions pending.

## 4. Firestore security

### GROWTH-H010 — Explicit reservation rule verification

Independently verify that the explicit growthUniqueKeys deny rule
is deployed and active in the Firestore emulator.

Verify that authenticated owners, other authenticated users, and
unauthenticated clients cannot directly:

- Read reservation documents.
- List reservation documents.
- Create reservation documents.
- Update reservation documents.
- Replace reservation documents.
- Delete reservation documents.

Existing emulator security tests passed, but the previous catch-all
deny rule also prevented these operations.

Status: Deferred explicit rule deployment verification.

## 5. Code quality and tooling

### GROWTH-H011 — Existing lint warnings

Resolve the existing unused-variable warnings in:

- historicalDocumentPreparation.test.ts
  - Unused _reason parameter.
- immutableMetadata.test.ts
  - Unused _version parameter.

Preserve the intended test behavior.

Status: Deferred nonblocking cleanup.

### GROWTH-H012 — Test runner compatibility

Review the reported Vite configuration compatibility warning
concerning ESM syntax in a CommonJS configuration context.

Avoid unrelated configuration changes during feature implementation.

Status: Deferred nonblocking tooling review.

## 6. Verification checkpoint

Checkpoint: Phase 6B.5A.2f.3
Date: 2026-12-13

Organization server regression:

- Test files: 25 passed.
- Tests: 1,874 passed.
- Failures: 0.
- Skips: 0.
- Growth emulator tests enabled.

Shared organization mutation utilities:

- Test files: 9 passed.
- Tests: 706 passed.
- Failures: 0.

Full project regression:

- Test files: 310 passed, 3 skipped.
- Tests: 33,592 passed, 75 skipped.
- Failures: 0.
- Growth emulator tests enabled.
- Other opt-in emulator suites were not explicitly enabled.

Project verification:

- TypeScript: passed.
- ESLint: passed with 2 existing warnings.
- Production build: passed.
- Static page generation: 35 of 35.
- Git diff integrity: passed.

This checkpoint establishes successful regression verification.
It does not establish production readiness for the incomplete
Growth module.

## 7. Handoff requirements

Before the final Growth hardening review:

- Complete all planned functional implementation.
- Update this register with newly identified risks.
- Identify all outstanding integration coverage.
- Document intentional architectural decisions.
- Record unresolved policy decisions.
- Verify that no known blocking defects remain.
- Provide Codex with the complete implementation and this register.
- Require corrective changes and regression tests for discovered defects.
- Require final security, persistence, and browser-level verification.
