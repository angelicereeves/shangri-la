import {
  Layers,
  Folder,
  FolderTree,
  Tags,
} from "lucide-react";

import type {
  OrganizationHierarchy,
} from "../../shared/organizationHierarchy";

interface OrganizationStatisticsProps {
  statistics: OrganizationHierarchy["statistics"];
}

export default function OrganizationStatistics({
  statistics,
}: OrganizationStatisticsProps) {
  const items = [
    {
      label: "Domains",
      value: statistics.domains,
      icon: Layers,
    },
    {
      label: "Categories",
      value: statistics.categories,
      icon: Folder,
    },
    {
      label: "Subcategories",
      value: statistics.subcategories,
      icon: FolderTree,
    },
    {
      label: "Tags",
      value: statistics.tags,
      icon: Tags,
    },
  ];

  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {items.map(({ label, value, icon: Icon }) => (
        <article
          key={label}
          className="rounded-2xl border border-border bg-surface p-4 sm:p-5"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="min-w-0 text-sm font-medium wrap-anywhere text-muted">
              {label}
            </p>

            <div className="hidden rounded-xl bg-primary/10 p-2.5 text-primary min-[480px]:block">
              <Icon className="h-5 w-5" />
            </div>
          </div>

          <p className="mt-3 text-3xl font-semibold tabular-nums">
            {value}
          </p>
        </article>
      ))}
    </div>
  );
}
