import {
  Archive,
  Layers,
  Folder,
  FolderTree,
  Tag,
} from "lucide-react";

import type {
  OrganizationArchiveStatus,
} from "../../shared/organizationHierarchy";

export type OrganizationPresentationKind =
  | "domain"
  | "category"
  | "subcategory"
  | "tag";

const icons = {
  domain: Layers,
  category: Folder,
  subcategory: FolderTree,
  tag: Tag,
};

export function OrganizationIcon({
  kind,
  color,
}: {
  kind: OrganizationPresentationKind;
  color?: string;
}) {
  const Icon = icons[kind];

  const safeColor =
    color && /^#[0-9a-f]{6}$/i.test(color)
      ? color
      : undefined;

  return (
    <span
      aria-hidden="true"
      className="relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"
    >
      <Icon className="h-5 w-5" />

      {safeColor && (
        <span
          className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-surface"
          style={{ backgroundColor: safeColor }}
        />
      )}
    </span>
  );
}

export function OrganizationArchiveBadge({
  status,
}: {
  status: OrganizationArchiveStatus;
}) {
  if (status === "active") {
    return null;
  }

  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-warning/10 px-2.5 py-1 text-xs font-medium text-warning">
      <Archive className="h-3 w-3" />

      {status === "direct"
        ? "Archived"
        : "Archived by parent"}
    </span>
  );
}

export function OrganizationEntityHeading({
  name,
  description,
  color,
  kind,
  archiveStatus,
}: {
  name: string;
  description?: string;
  color?: string;
  kind: OrganizationPresentationKind;
  archiveStatus: OrganizationArchiveStatus;
}) {
  return (
    <div className="flex min-w-0 items-start gap-3">
      <OrganizationIcon
        kind={kind}
        color={color}
      />

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="break-words font-semibold">
            {name}
          </span>

          <OrganizationArchiveBadge
            status={archiveStatus}
          />
        </div>

        {description && (
          <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed text-muted">
            {description}
          </p>
        )}
      </div>
    </div>
  );
}
