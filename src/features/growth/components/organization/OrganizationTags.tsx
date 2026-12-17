import { Tags } from "lucide-react";

import type {
  GrowthTag,
} from "@/types/growth/organization";

import type {
  OrganizationNode,
} from "../../shared/organizationHierarchy";

import {
  OrganizationEntityHeading,
} from "./OrganizationPresentation";

import OrganizationEntityActions from "./OrganizationEntityActions";

import type {
  OrganizationAction,
} from "./OrganizationActionEditor";

import type {
  OrganizationEditorKind,
} from "./organizationEditorTypes";

export default function OrganizationTags({
  tags,
  actionsDisabled,
  onEdit,
  onAction,
}: {
  tags: readonly OrganizationNode<GrowthTag>[];
  actionsDisabled: boolean;
  onAction: (
    action: OrganizationAction,
    kind: OrganizationEditorKind,
    entityId: string,
  ) => void;
  onEdit: (
    kind: OrganizationEditorKind,
    entityId: string,
  ) => void;
}) {
  if (tags.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-border px-6 py-10 text-center">
        <Tags className="mx-auto h-8 w-8 text-primary" />

        <h3 className="mt-3 font-semibold">
          No tags in this view
        </h3>

        <p className="mx-auto mt-2 max-w-md text-sm text-muted">
          Tags help you connect related skills,
          learning resources and activities across
          different areas of your growth.
        </p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {tags.map((tag) => (
        <article
          key={tag.entity.id}
          className="flex min-w-0 items-start justify-between gap-2 rounded-2xl border border-border bg-surface p-4"
        >
          <div className="min-w-0 flex-1">
            <OrganizationEntityHeading
              name={tag.entity.name}
              description={tag.entity.description}
              color={tag.entity.color}
              kind="tag"
              archiveStatus={tag.archiveStatus}
            />
          </div>

          <OrganizationEntityActions
            kind="tag"
            entityId={tag.entity.id}
            name={tag.entity.name}
            archiveStatus={tag.archiveStatus}
            disabled={actionsDisabled}
            onEdit={onEdit}
            onAction={onAction}
          />
        </article>
      ))}
    </div>
  );
}
