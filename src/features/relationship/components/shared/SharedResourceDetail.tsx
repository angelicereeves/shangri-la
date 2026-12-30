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

import SharedScheduleContent from "./SharedScheduleContent";
import SharedHabitContent from "./SharedHabitContent";
import SharedGoalContent from "./SharedGoalContent";
import SharedGrowthContent from "./SharedGrowthContent";

import {
  formatSharedLabel,
  SharedEmpty,
} from "./SharedResourcePresentation";

interface Props {
  resource: SharedResourceViewResponse;
  ownerName?: string;
  onClose: () => void;
  onRefresh: () => void;
}

export default function SharedResourceDetail({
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
          >
            <RefreshCw size={17} aria-hidden="true" />
            Refresh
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
                  Collaborative editing controls will be available
                  in the next implementation stage.
                </p>
              </>
            )}
          </div>
        </div>
      </div>

      {resource.resource.module === "schedule" ? (
        <SharedScheduleContent
          resourceType={resource.resource.resourceType}
          content={content}
        />
      ) : resource.resource.module === "habits" ? (
        <SharedHabitContent content={content} />
      ) : resource.resource.module === "goals" ? (
        <SharedGoalContent content={content} />
      ) : resource.resource.module === "growth" ? (
        <SharedGrowthContent
          resourceType={resource.resource.resourceType}
          content={content}
        />
      ) : (
        <SharedEmpty>
          This resource type is not supported.
        </SharedEmpty>
      )}
    </div>
  );
}
