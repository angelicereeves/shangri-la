import { ChevronDown, Layers } from "lucide-react";

import type {
  OrganizationDomainNode,
  OrganizationCategoryNode,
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

import type {
  OrganizationMovableKind,
} from "../../shared/organizationMovement";

interface OrganizationTreeActions {
  onMove: (
    kind: OrganizationMovableKind,
    entityId: string,
  ) => void;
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
}

function CategoryBranch({
  node,
  actionsDisabled,
  onEdit,
  onAction,
  onMove,
}: {
  node: OrganizationCategoryNode;
} & OrganizationTreeActions) {
  return (
    <div className="relative rounded-xl border border-border bg-surface">
      <details
        open
        className="group/category p-3 sm:p-4"
      >
        <summary className="flex cursor-pointer list-none items-start justify-between gap-3 pr-28 [&::-webkit-details-marker]:hidden">
          <OrganizationEntityHeading
            name={node.entity.name}
            description={node.entity.description}
            color={node.entity.color}
            kind="category"
            archiveStatus={node.archiveStatus}
          />

          <div className="flex shrink-0 items-center gap-2">
            <span className="rounded-full bg-primary/10 px-2 py-1 text-xs text-primary">
              {node.subcategories.length}
            </span>

            <ChevronDown
              className="h-4 w-4 text-muted transition-transform group-open/category:rotate-180"
              aria-hidden="true"
            />
          </div>
        </summary>

        <div className="mt-4 space-y-3 border-l border-border pl-3 sm:pl-5">
          {node.subcategories.length === 0 ? (
            <p className="py-2 text-sm text-muted">
              No subcategories in this view.
            </p>
          ) : (
            node.subcategories.map((subcategory) => (
              <div
                key={subcategory.entity.id}
                className="flex min-w-0 items-start justify-between gap-2 rounded-xl bg-surface-secondary p-3"
              >
                <div className="min-w-0 flex-1">
                  <OrganizationEntityHeading
                    name={subcategory.entity.name}
                    description={subcategory.entity.description}
                    color={subcategory.entity.color}
                    kind="subcategory"
                    archiveStatus={subcategory.archiveStatus}
                  />
                </div>

                <OrganizationEntityActions
                  kind="subcategory"
                  entityId={subcategory.entity.id}
                  name={subcategory.entity.name}
                  archiveStatus={subcategory.archiveStatus}
                  disabled={actionsDisabled}
                  onEdit={onEdit}
                  onAction={onAction}
                  onMove={onMove}
                />
              </div>
            ))
          )}
        </div>
      </details>

      <div className="absolute right-2 top-2 sm:right-3 sm:top-3">
        <OrganizationEntityActions
          kind="category"
          entityId={node.entity.id}
          name={node.entity.name}
          archiveStatus={node.archiveStatus}
          disabled={actionsDisabled}
          onEdit={onEdit}
          onAction={onAction}
          onMove={onMove}
        />
      </div>
    </div>
  );
}

function DomainBranch({
  node,
  actionsDisabled,
  onEdit,
  onAction,
  onMove,
}: {
  node: OrganizationDomainNode;
} & OrganizationTreeActions) {
  return (
    <div className="relative overflow-hidden rounded-2xl border border-border bg-surface">
      <details
        open
        className="group/domain"
      >
        <summary className="flex cursor-pointer list-none items-start justify-between gap-3 p-4 pr-14 sm:p-5 sm:pr-16 [&::-webkit-details-marker]:hidden">
          <OrganizationEntityHeading
            name={node.entity.name}
            description={node.entity.description}
            color={node.entity.color}
            kind="domain"
            archiveStatus={node.archiveStatus}
          />

          <div className="flex shrink-0 items-center gap-2">
            <span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">
              {node.categories.length}
            </span>

            <ChevronDown
              className="h-5 w-5 text-muted transition-transform group-open/domain:rotate-180"
              aria-hidden="true"
            />
          </div>
        </summary>

        <div className="space-y-3 border-t border-border bg-surface-secondary/40 p-3 sm:p-5">
          {node.categories.length === 0 ? (
            <p className="py-3 text-center text-sm text-muted">
              No categories in this view.
            </p>
          ) : (
            node.categories.map((category) => (
              <CategoryBranch
                key={category.entity.id}
                node={category}
                actionsDisabled={actionsDisabled}
                onEdit={onEdit}
                onAction={onAction}
                onMove={onMove}
              />
            ))
          )}
        </div>
      </details>

      <div className="absolute right-3 top-3 sm:right-4 sm:top-4">
        <OrganizationEntityActions
          kind="domain"
          entityId={node.entity.id}
          name={node.entity.name}
          archiveStatus={node.archiveStatus}
          disabled={actionsDisabled}
          onEdit={onEdit}
          onAction={onAction}
          onMove={onMove}
        />
      </div>
    </div>
  );
}

export default function OrganizationTree({
  domains,
  actionsDisabled,
  onEdit,
  onAction,
  onMove,
}: {
  domains: readonly OrganizationDomainNode[];
} & OrganizationTreeActions) {
  if (domains.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-border px-6 py-12 text-center">
        <Layers className="mx-auto h-10 w-10 text-primary" />

        <h3 className="mt-4 font-semibold">
          No domains in this view
        </h3>

        <p className="mx-auto mt-2 max-w-md text-sm text-muted">
          Domains are the broad areas of your growth.
          Categories and subcategories help you organize
          each area into more specific interests.
        </p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 items-start gap-4 2xl:grid-cols-2">
      {domains.map((domain) => (
        <DomainBranch
          key={domain.entity.id}
          node={domain}
          actionsDisabled={actionsDisabled}
          onEdit={onEdit}
          onAction={onAction}
          onMove={onMove}
        />
      ))}
    </div>
  );
}
