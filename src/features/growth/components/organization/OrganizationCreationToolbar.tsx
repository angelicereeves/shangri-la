"use client";

import {
  Layers,
  Folder,
  FolderTree,
  Tag,
  Plus,
} from "lucide-react";

import type {
  OrganizationEditorKind,
} from "./organizationEditorTypes";

interface OrganizationCreationToolbarProps {
  disabled: boolean;
  canCreateCategory: boolean;
  canCreateSubcategory: boolean;
  onCreate: (
    kind: OrganizationEditorKind,
  ) => void;
}

export default function OrganizationCreationToolbar({
  disabled,
  canCreateCategory,
  canCreateSubcategory,
  onCreate,
}: OrganizationCreationToolbarProps) {
  const actions = [
    {
      kind: "domain",
      label: "New domain",
      icon: Layers,
      available: true,
      reason: "",
    },
    {
      kind: "category",
      label: "New category",
      icon: Folder,
      available: canCreateCategory,
      reason: "Create an active domain first.",
    },
    {
      kind: "subcategory",
      label: "New subcategory",
      icon: FolderTree,
      available: canCreateSubcategory,
      reason: "Create an active category first.",
    },
    {
      kind: "tag",
      label: "New tag",
      icon: Tag,
      available: true,
      reason: "",
    },
  ] as const;

  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {actions.map(
        ({
          kind,
          label,
          icon: Icon,
          available,
          reason,
        }) => (
          <button
            key={kind}
            type="button"
            disabled={disabled || !available}
            onClick={() => onCreate(kind)}
            title={!available ? reason : undefined}
            className="group flex min-w-0 items-center gap-3 rounded-xl border border-border bg-surface p-3 text-left transition-colors hover:border-primary/40 hover:bg-primary/5 disabled:cursor-not-allowed disabled:opacity-40 sm:p-4"
          >
            <span className="hidden rounded-lg bg-primary/10 p-2 text-primary min-[480px]:block">
              <Icon
                className="h-5 w-5"
                aria-hidden="true"
              />
            </span>

            <span className="min-w-0 flex-1 text-sm font-medium wrap-anywhere">
              {label}
            </span>

            <Plus
              className="hidden h-4 w-4 shrink-0 text-primary sm:block"
              aria-hidden="true"
            />
          </button>
        ),
      )}
    </div>
  );
}
