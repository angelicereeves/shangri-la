import Link from "next/link";

import { ArrowRight } from "lucide-react";

import type {
  SettingsSectionDefinition,
} from "@/config/settings";

interface SettingsDirectoryCardProps {
  section: SettingsSectionDefinition;
}

export default function SettingsDirectoryCard({
  section,
}: SettingsDirectoryCardProps) {
  const Icon = section.icon;

  const content = (
    <>
      <div className="flex items-start justify-between gap-4">
        <div
          className="
            flex size-12 shrink-0
            items-center justify-center
            rounded-2xl bg-primary-light
            text-primary transition-colors
            group-hover:bg-primary-soft
          "
        >
          <Icon
            size={24}
            strokeWidth={1.7}
            aria-hidden="true"
          />
        </div>

        {section.available ? (
          <ArrowRight
            size={20}
            className="
              shrink-0 text-muted
              transition-transform
              group-hover:translate-x-1
              group-hover:text-primary
            "
            aria-hidden="true"
          />
        ) : (
          <span
            className="
              rounded-full bg-surface-secondary
              px-3 py-1 text-xs text-muted
            "
          >
            Coming soon
          </span>
        )}
      </div>

      <h3 className="mt-5 text-xl">
        {section.title}
      </h3>

      <p className="mt-3 flex-1 text-sm leading-6 text-muted">
        {section.description}
      </p>

      {section.available && (
        <span className="mt-5 text-sm font-semibold text-primary">
          Manage settings
        </span>
      )}
    </>
  );

  const className =
    "surface-card flex min-w-0 flex-col p-6";

  if (!section.available) {
    return (
      <article className={className}>
        {content}
      </article>
    );
  }

  return (
    <Link
      href={section.href}
      className={`
        ${className} group transition-colors
        hover:border-primary/40
      `}
    >
      {content}
    </Link>
  );
}
