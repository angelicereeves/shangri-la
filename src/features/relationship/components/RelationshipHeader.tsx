"use client";

import {
  Heart,
  Plus,
  UserPlus,
} from "lucide-react";

interface RelationshipHeaderProps {
  onCreate: () => void;
  onConnect: () => void;
  disabled?: boolean;
}

export default function RelationshipHeader({
  onCreate,
  onConnect,
  disabled = false,
}: RelationshipHeaderProps) {
  return (
    <header className="surface-card relative overflow-hidden p-6 sm:p-8">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full bg-primary-soft opacity-60 blur-3xl"
      />

      <div className="relative flex flex-col gap-6 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex items-start gap-4">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-primary-soft text-foreground sm:h-16 sm:w-16">
            <Heart size={30} aria-hidden="true" />
          </div>

          <div>
            <p className="eyebrow mb-2 text-muted">
              Your personal growth
            </p>

            <h1 className="font-heading text-3xl font-semibold tracking-tight sm:text-4xl">
              Relationships
            </h1>

            <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted sm:text-base">
              Nurture meaningful connections, celebrate important
              moments, and grow together with the people who matter.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            className="button-secondary"
            onClick={onConnect}
            disabled={disabled}
          >
            <UserPlus size={18} aria-hidden="true" />
            Connect
          </button>

          <button
            type="button"
            className="button-primary"
            onClick={onCreate}
            disabled={disabled}
          >
            <Plus size={18} aria-hidden="true" />
            Add relationship
          </button>
        </div>
      </div>
    </header>
  );
}
