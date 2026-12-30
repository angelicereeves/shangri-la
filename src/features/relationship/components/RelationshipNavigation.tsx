"use client";

import {
  LayoutDashboard,
  Heart,
  Users,
  Share2,
  Inbox,
} from "lucide-react";

export const relationshipSections = [
  {
    id: "overview",
    label: "Overview",
    icon: LayoutDashboard,
  },
  {
    id: "relationships",
    label: "Relationships",
    icon: Heart,
  },
  {
    id: "connections",
    label: "Connections",
    icon: Users,
  },
  {
    id: "sharing",
    label: "Sharing",
    icon: Share2,
  },
  {
    id: "shared-with-me",
    label: "Shared With Me",
    icon: Inbox,
  },
] as const;

export type RelationshipSection =
  (typeof relationshipSections)[number]["id"];

interface RelationshipNavigationProps {
  activeSection: RelationshipSection;
  onChange: (section: RelationshipSection) => void;
  disabled?: boolean;
}

export default function RelationshipNavigation({
  activeSection,
  onChange,
  disabled = false,
}: RelationshipNavigationProps) {
  return (
    <nav
      aria-label="Relationship workspace"
      className="flex gap-2 overflow-x-auto rounded-2xl border border-border bg-surface p-2"
    >
      {relationshipSections.map(({ id, label, icon: Icon }) => {
        const active = activeSection === id;

        return (
          <button
            key={id}
            type="button"
            disabled={disabled}
            aria-current={active ? "page" : undefined}
            onClick={() => onChange(id)}
            className={[
              "flex min-h-12 shrink-0 items-center justify-center gap-2",
              "rounded-xl px-4 py-3 text-sm font-semibold",
              "transition-colors sm:flex-1",
              active
                ? "bg-primary-soft text-foreground"
                : "text-muted hover:bg-surface-secondary hover:text-foreground",
            ].join(" ")}
          >
            <Icon size={18} aria-hidden="true" />
            {label}
          </button>
        );
      })}
    </nav>
  );
}
