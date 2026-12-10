# Account Deletion

Status: Deferred implementation

## Purpose

Allow users to permanently delete their Shangri-La
account and associated personal data through a secure,
authenticated and recoverable deletion workflow.

## Preconditions

- All personal-data modules must be integrated.
- Every user-owned collection must be inventoried.
- Shared-data ownership policies must be established.
- Authentication and storage cleanup must be supported.
- Deletion recovery procedures must be implemented.

## User Experience

The account deletion interface must:

- Clearly explain the permanent consequences.
- Offer a personal data export before deletion.
- Require explicit confirmation.
- Require recent authentication.
- Prevent accidental duplicate deletion requests.
- Communicate deletion progress accurately.
- Never report success before deletion is complete.

## Authentication and Authorization

- Derive account identity from verified authentication.
- Never accept a client-supplied target UID.
- Require recent authentication.
- Support appropriate reauthentication methods.
- Reject unauthorized or expired requests.

## Personal Data Inventory

Deletion must account for:

- User profile
- Preferences
- Onboarding and personalization
- Schedule templates and assignments
- Schedule overrides and daily records
- Schedule metadata
- Habits and habit revisions
- Habit completion records
- Habit deletion locks and metadata
- Journal entries
- Goals and associated historical records
- Wellness records
- Personal and professional growth records
- Relationship data
- Insights and achievements
- Uploaded personal files
- Future user-owned collections

This inventory must be reconciled against the final
database architecture before implementation.

## Shared Data

Shared records must not be deleted indiscriminately.

Relationship connections and other shared resources
require explicit ownership, retention and unlinking
policies that protect other users' data.

## Deletion Architecture

The deletion workflow must:

- Execute through trusted server infrastructure.
- Maintain a durable deletion operation record.
- Prevent new personal-data writes during deletion.
- Support bounded and resumable deletion batches.
- Handle nested Firestore subcollections.
- Support safe retries and idempotent execution.
- Remove applicable personal storage objects.
- Revoke active authentication sessions.
- Remove the Firebase Authentication account.
- Verify completion before reporting success.

The operation record must not depend on the continued
existence of the user document.

## Failure Recovery

The system must distinguish between:

- Requested
- In progress
- Retry required
- Failed
- Completed

Partial failures must not leave the system unable
to resume deletion.

Deletion must not be presented as reversible once
permanent removal has begun.

## Privacy and Logging

- Do not log personal record contents.
- Do not log credentials or authentication tokens.
- Minimize retained deletion-operation metadata.
- Establish retention policies for operational records.
- Establish backup retention and deletion policies.

## Verification Requirements

Required coverage includes:

- Unauthorized deletion attempts
- Cross-account isolation
- Recent authentication enforcement
- Duplicate requests
- Concurrent writes
- Large personal datasets
- Nested collections
- Partial deletion failures
- Interrupted operations
- Retry and recovery behavior
- Shared-data preservation
- Authentication cleanup
- Storage cleanup
- Complete deletion verification

## Current Scope

The Settings module provides personal data export.

Permanent account deletion remains unavailable until
the complete deletion architecture is implemented
and verified.

The interface must not provide a nonfunctional or
partially implemented destructive action.
