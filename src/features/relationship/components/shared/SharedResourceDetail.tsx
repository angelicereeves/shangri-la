import {
  ArrowLeft,
  Eye,
  Pencil,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";

import type {
  SharedResourceViewResponse,
} from "@/lib/validation/relationship/sharedResourceResponses";

import type {
  CollaborativeMutationController,
} from "../../hooks/useCollaborativeMutation";

import SharedScheduleContent from "./SharedScheduleContent";
import SharedHabitContent from "./SharedHabitContent";
import SharedGoalContent from "./SharedGoalContent";
import SharedGrowthContent from "./SharedGrowthContent";

import {
  formatSharedLabel,
  SharedEmpty,
} from "./SharedResourcePresentation";

interface Props {
  mutation: CollaborativeMutationController;
  refreshing: boolean;
  refreshFailed: boolean;
  refreshError: string | null;
  resource: SharedResourceViewResponse;
  ownerName?: string;
  onClose: () => void;
  onRefresh: () => void;
}

export default function SharedResourceDetail({
  mutation,
  refreshing,
  refreshFailed,
  refreshError,
  resource,
  ownerName,
  onClose,
  onRefresh,
}: Props) {
  const {
    summary,
    permissions,
    content,
  } = resource;

  const uncertainRequestMatches =
    mutation.uncertainRequest !== null &&
    mutation.uncertainRequest.input.grantId ===
      resource.grantId &&
    mutation.uncertainRequest.input.resource.module ===
      resource.resource.module &&
    mutation.uncertainRequest.input.resource.resourceType ===
      resource.resource.resourceType &&
    mutation.uncertainRequest.input.resource.resourceId ===
      resource.resource.resourceId &&
    mutation.uncertainRequest.input.resource.ownerUserId ===
      resource.resource.ownerUserId;

  const resourceUnavailable =
    refreshing ||
    refreshFailed;

  const editingDisabled =
    resourceUnavailable ||
    mutation.busy ||
    mutation.uncertain;

  return (
    <div className="space-y-5">
      <div className="surface-card space-y-5 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            className="button-secondary"
            onClick={onClose}
          >
            <ArrowLeft size={17} aria-hidden="true" />
            Back to shared resources
          </button>

          <button
            type="button"
            className="button-secondary"
            onClick={onRefresh}
            disabled={refreshing}
          >
            <RefreshCw
              size={17}
              className={refreshing ? "motion-safe:animate-spin" : ""}
              aria-hidden="true"
            />
            {refreshing ? "Refreshing..." : "Refresh"}
          </button>
        </div>

        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <span className="badge">
              {formatSharedLabel(resource.resource.module)}
            </span>

            <span className="badge">
              {formatSharedLabel(resource.resource.resourceType)}
            </span>

            <span className="badge">
              {permissions.canCollaborate ? (
                <Pencil size={14} aria-hidden="true" />
              ) : (
                <Eye size={14} aria-hidden="true" />
              )}

              {permissions.canCollaborate
                ? "Collaborative access"
                : "View only"}
            </span>
          </div>

          <h2 className="break-words font-heading text-2xl font-semibold">
            {summary.title}
          </h2>

          <p className="text-sm text-muted">
            Shared by {ownerName ?? "a connected account"}
          </p>

          {summary.description && (
            <p className="whitespace-pre-wrap break-words">
              {summary.description}
            </p>
          )}

          {summary.categoryLabel && (
            <span className="badge">
              {summary.categoryLabel}
            </span>
          )}
        </div>

        <div className="flex items-start gap-3 rounded-xl bg-surface-secondary p-4">
          <ShieldCheck
            size={21}
            className="shrink-0 text-success"
            aria-hidden="true"
          />

          <div className="space-y-2">
            <p className="font-medium">
              Your access permissions
            </p>

            <p className="text-sm text-muted">
              This resource belongs to another account.
              You cannot manage its sharing permissions.
            </p>

            {permissions.canCollaborate && (
              <>
                <div className="flex flex-wrap gap-2">
                  {permissions.capabilities.map((capability) => (
                    <span key={capability} className="badge">
                      {formatSharedLabel(
                        capability.replace(/\./g, " ")
                      )}
                    </span>
                  ))}
                </div>

                <p className="text-sm text-muted">
                  You can perform supported actions permitted
                  by the resource owner.
                </p>
              </>
            )}
          </div>
        </div>
      </div>

      {refreshing && (
        <div
          role="status"
          className="rounded-xl border border-border bg-surface-secondary p-4 text-sm text-muted"
        >
          Checking for resource and permission updates...
        </div>
      )}

      {refreshFailed && (
        <div
          role="alert"
          className="space-y-2 rounded-xl border border-warning/20 bg-warning/5 p-4"
        >
          <p className="font-medium text-warning">
            Unable to refresh this resource
          </p>

          <p className="text-sm text-muted">
            {refreshError}
          </p>

          <p className="text-sm text-muted">
            The displayed information may be outdated.
            Refresh successfully before making changes.
          </p>

          <button
            type="button"
            className="button-secondary"
            onClick={onRefresh}
            disabled={refreshing}
          >
            Try again
          </button>
        </div>
      )}

      {mutation.uncertain && (
        <div
          role="alert"
          className="space-y-3 rounded-xl border border-warning/20 bg-warning/5 p-4"
        >
          <p className="font-semibold text-warning">
            Previous action outcome uncertain
          </p>

          <p className="text-sm text-muted">
            Review the refreshed resource before making
            another change. The previous action may have
            been completed.
          </p>

          <button
            type="button"
            className="button-secondary"
            disabled={
              refreshing ||
              refreshFailed ||
              mutation.busy ||
              !uncertainRequestMatches
            }
            onClick={mutation.acknowledgeUncertainOutcome}
          >
            I have reviewed the resource
          </button>
        </div>
      )}

      {resource.resource.module === "schedule" ? (
        <SharedScheduleContent
          resourceUpdatedAt={summary.updatedAt}
          resourceType={resource.resource.resourceType}
          content={content}
          permissions={permissions}
          target={{
            grantId: resource.grantId,
            expectedGrantRevision: resource.grantRevision,
            resource: resource.resource,
          }}
          mutation={mutation}
          editingDisabled={editingDisabled}
          resourceUnavailable={resourceUnavailable}
        />
      ) : resource.resource.module === "habits" ? (
        <SharedHabitContent
          content={content}
          permissions={permissions}
          target={{
            grantId: resource.grantId,
            expectedGrantRevision: resource.grantRevision,
            resource: resource.resource,
          }}
          mutation={mutation}
          editingDisabled={
            editingDisabled || resourceUnavailable
          }
        />
      ) : resource.resource.module === "goals" ? (
        <SharedGoalContent
          content={content}
          permissions={permissions}
          target={{
            grantId: resource.grantId,
            expectedGrantRevision: resource.grantRevision,
            resource: resource.resource,
          }}
          mutation={mutation}
          editingDisabled={editingDisabled}
        />
      ) : resource.resource.module === "growth" ? (
        <SharedGrowthContent
          resourceType={resource.resource.resourceType}
          content={content}
          permissions={permissions}
          target={{
            grantId: resource.grantId,
            expectedGrantRevision: resource.grantRevision,
            resource: resource.resource,
          }}
          mutation={mutation}
          editingDisabled={editingDisabled}
        />
      ) : (
        <SharedEmpty>
          This resource type is not supported.
        </SharedEmpty>
      )}
    </div>
  );
}
