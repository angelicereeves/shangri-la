import {
  useId,
  type ReactNode,
} from "react";

import type { LucideIcon } from "lucide-react";

interface SettingsCardProps {
  title: string;
  description?: string;
  icon?: LucideIcon;
  children: ReactNode;
  className?: string;
}

export default function SettingsCard({
  title,
  description,
  icon: Icon,
  children,
  className = "",
}: SettingsCardProps) {
  const headingId = useId();

  return (
    <section
      aria-labelledby={headingId}
      className={`surface-card p-6 sm:p-8 ${className}`}
    >
      <div className="flex items-start gap-4">
        {Icon && (
          <div
            className="
              flex size-12 shrink-0
              items-center justify-center
              rounded-2xl bg-primary-light
              text-primary
            "
          >
            <Icon
              size={24}
              strokeWidth={1.7}
              aria-hidden="true"
            />
          </div>
        )}

        <div className="min-w-0">
          <h2
            id={headingId}
            className="text-xl sm:text-2xl"
          >
            {title}
          </h2>

          {description && (
            <p className="mt-2 text-sm leading-6 text-muted">
              {description}
            </p>
          )}
        </div>
      </div>

      <div className="mt-6">
        {children}
      </div>
    </section>
  );
}
