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
      className="grid grid-cols-2 gap-2 rounded-2xl border border-border bg-surface p-2 sm:grid-cols-5"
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
              "flex min-h-12 min-w-0 items-center justify-center gap-2",
              "rounded-xl px-2 py-3 text-center text-xs font-semibold leading-tight sm:px-3 sm:text-sm",
              "whitespace-normal transition-colors",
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
