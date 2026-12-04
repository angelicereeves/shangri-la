"use client";

import {
  useId,
  useState,
  type ReactNode,
} from "react";

import {
  ChevronDown,
  type LucideIcon,
} from "lucide-react";

interface CollapsibleSectionProps {
  title: string;
  description?: string;
  icon: LucideIcon;
  children: ReactNode;
  defaultExpanded?: boolean;
}

export default function CollapsibleSection({
  title,
  description,
  icon: Icon,
  children,
  defaultExpanded = true,
}: CollapsibleSectionProps) {
  const buttonId = useId();
  const panelId = useId();

  const [expanded, setExpanded] =
    useState(defaultExpanded);

  return (
    <section
      className="
        min-w-0 overflow-hidden rounded-2xl
        border border-primary/15
        bg-primary/5
      "
    >
      <h2>
        <button
          id={buttonId}
          type="button"
          aria-expanded={expanded}
          aria-controls={panelId}
          onClick={() =>
            setExpanded((previous) => !previous)
          }
          className="
            group flex w-full min-w-0
            cursor-pointer items-center
            justify-between gap-4
            rounded-2xl p-4 text-left
            transition-colors
            hover:bg-primary/5 sm:p-6
            focus-visible:outline-2
            focus-visible:-outline-offset-2
            focus-visible:outline-primary
          "
        >
          <span className="flex min-w-0 items-start gap-3">
            <span
              className="
                flex h-11 w-11 shrink-0
                items-center justify-center
                rounded-xl bg-primary/10
                text-primary
              "
            >
              <Icon
                aria-hidden="true"
                className="h-5 w-5"
              />
            </span>

            <span className="min-w-0">
              <span className="block text-lg font-semibold sm:text-xl">
                {title}
              </span>

              {description && (
                <span className="mt-1 block text-sm font-normal leading-relaxed text-muted">
                  {description}
                </span>
              )}
            </span>
          </span>

          <span className="flex shrink-0 items-center gap-2">
            <span className="hidden text-xs font-medium text-muted sm:inline">
              {expanded ? "Collapse" : "Expand"}
            </span>

            <span
              className="
                flex h-9 w-9 items-center
                justify-center rounded-xl
                bg-primary/10 text-primary
                transition-colors
                group-hover:bg-primary/20
              "
            >
              <ChevronDown
                aria-hidden="true"
                className={`
                  h-5 w-5 transition-transform
                  duration-200
                  motion-reduce:transition-none
                  ${expanded ? "rotate-180" : ""}
                `}
              />
            </span>
          </span>
        </button>
      </h2>

      <div
        id={panelId}
        role="region"
        aria-labelledby={buttonId}
        hidden={!expanded}
      >
        <div className="min-w-0 px-4 pb-4 sm:px-6 sm:pb-6">
          {children}
        </div>
      </div>
    </section>
  );
}