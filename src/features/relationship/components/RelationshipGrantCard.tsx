"use client";

import {
  LockKeyhole,
  Eye,
  Pencil,
  ShieldOff,
  RotateCcw,
} from "lucide-react";

import type {
  RelationshipSharingGrant,
} from "@/types/relationship/sharing";

import type {
  ResourceDefinition,
} from "@/types/relationship/resources";

interface Props {
  grant: RelationshipSharingGrant;
  definition?: ResourceDefinition;
  resourceTitle?: string;
  relationshipName?: string;
  disabled?: boolean;
  onEdit: () => void;
  onRevoke: () => void;
  onReshare: () => void;
}

const modeDetails = {
  associated: {
    label: "Private association",
    icon: LockKeyhole,
  },
  shared: {
    label: "Shared",
    icon: Eye,
  },
  collaborative: {
    label: "Collaborative",
    icon: Pencil,
  },
} as const;

export default function RelationshipGrantCard({
  grant,
  definition,
  resourceTitle,
  relationshipName,
  disabled = false,
  onEdit,
  onRevoke,
  onReshare,
}: Props) {
  const details = modeDetails[grant.mode];
  const Icon = details.icon;
  const active = grant.status === "active";

  return (
    <article className="surface-card flex min-w-0 flex-col gap-4 p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <div className="shrink-0 rounded-xl bg-primary-soft p-3">
            <Icon size={22} aria-hidden="true" />
          </div>

          <div className="min-w-0">
            <h3 className="break-words font-semibold">
              {resourceTitle ||
                `${definition?.singularLabel || grant.resource.resourceType} resource`}
            </h3>

            <p className="muted-text mt-1 break-words text-sm">
              {relationshipName || "Relationship record"}
            </p>
          </div>
        </div>

        <span className="badge shrink-0">
          {active ? "Active" : "Revoked"}
        </span>
      </div>

      <div className="flex flex-wrap gap-2">
        <span className="badge capitalize">
          {grant.resource.module}
        </span>

        <span className="badge">
          {details.label}
        </span>
      </div>

      {!resourceTitle && (
        <p className="muted-text break-all text-xs">
          Resource ID: {grant.resource.resourceId}
        </p>
      )}

      {grant.mode === "collaborative" && (
        <div className="space-y-2">
          <p className="text-sm font-medium">
            Permitted actions
          </p>

          <div className="flex flex-wrap gap-2">
            {grant.capabilities.map((id) => (
              <span key={id} className="badge break-all">
                {definition?.collaborativeCapabilities.find(
                  (capability) => capability.id === id,
                )?.label || id}
              </span>
            ))}
          </div>
        </div>
      )}

      <div className="muted-text space-y-1 text-xs">
        <p>
          Created:{" "}
          {new Date(grant.createdAt).toLocaleDateString()}
        </p>

        <p>
          Updated:{" "}
          {new Date(grant.updatedAt).toLocaleDateString()}
        </p>

        {grant.revokedAt && (
          <p>
            Revoked:{" "}
            {new Date(grant.revokedAt).toLocaleDateString()}
          </p>
        )}
      </div>

      <div className="mt-auto flex flex-wrap gap-2 border-t border-border pt-4">
        {active ? (
          <>
            {grant.mode !== "associated" && (
              <button
                type="button"
                className="button-secondary"
                disabled={disabled || !definition}
                onClick={onEdit}
              >
                <Pencil size={16} aria-hidden="true" />
                Edit access
              </button>
            )}

            <button
              type="button"
              className="button-secondary text-danger"
              disabled={disabled}
              onClick={onRevoke}
            >
              <ShieldOff size={16} aria-hidden="true" />

              {grant.mode === "associated"
                ? "Remove association"
                : "Revoke access"}
            </button>
          </>
        ) : (
          <button
            type="button"
            className="button-secondary"
            disabled={disabled || !definition}
            onClick={onReshare}
          >
            <RotateCcw size={16} aria-hidden="true" />

            {grant.mode === "associated"
              ? "Restore association"
              : "Reshare"}
          </button>
        )}
      </div>
    </article>
  );
}
