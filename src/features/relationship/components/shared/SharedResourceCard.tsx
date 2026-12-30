import {
  CalendarDays,
  ListChecks,
  Target,
  Sprout,
  HeartPulse,
  Eye,
  Pencil,
  ArrowRight,
} from "lucide-react";

import type {
  SharedResourceListItemResponse,
} from "@/lib/validation/relationship/sharedResourceResponses";

import {
  formatSharedLabel,
} from "./SharedResourcePresentation";

const moduleIcons = {
  schedule: CalendarDays,
  habits: ListChecks,
  goals: Target,
  growth: Sprout,
  wellness: HeartPulse,
};

interface Props {
  item: SharedResourceListItemResponse;
  ownerName?: string;
  onOpen: () => void;
}

export default function SharedResourceCard({
  item,
  ownerName,
  onOpen,
}: Props) {
  const Icon = moduleIcons[item.resource.module];

  return (
    <article className="surface-card flex min-w-0 flex-col gap-4 p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
          <Icon size={22} aria-hidden="true" />
        </div>

        <span className="badge">
          {item.permissions.canCollaborate ? (
            <Pencil size={14} aria-hidden="true" />
          ) : (
            <Eye size={14} aria-hidden="true" />
          )}

          {item.permissions.canCollaborate
            ? "Collaborative"
            : "View only"}
        </span>
      </div>

      <div className="space-y-2">
        <p className="text-xs font-medium uppercase tracking-wide text-muted">
          {formatSharedLabel(item.resource.module)}
          {" · "}
          {formatSharedLabel(item.resource.resourceType)}
        </p>

        <h3 className="break-words font-heading text-xl font-semibold">
          {item.summary.title}
        </h3>

        <p className="text-sm text-muted">
          Shared by {ownerName ?? "a connected account"}
        </p>

        {item.summary.description && (
          <p className="line-clamp-3 whitespace-pre-wrap break-words text-sm text-muted">
            {item.summary.description}
          </p>
        )}
      </div>

      {item.summary.categoryLabel && (
        <div>
          <span className="badge">
            {item.summary.categoryLabel}
          </span>
        </div>
      )}

      {item.permissions.canCollaborate && (
        <p className="text-sm text-muted">
          {item.permissions.capabilities.length} permitted
          collaboration {item.permissions.capabilities.length === 1
            ? "action"
            : "actions"}
        </p>
      )}

      <button
        type="button"
        className="button-secondary mt-auto w-full justify-between"
        onClick={onOpen}
      >
        Open resource
        <ArrowRight size={17} aria-hidden="true" />
      </button>
    </article>
  );
}
