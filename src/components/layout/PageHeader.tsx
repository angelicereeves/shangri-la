import type { ReactNode } from "react";

import type { LucideIcon } from "lucide-react";

interface PageHeaderProps {
  title: string;

  description?: string;

  eyebrow?: string;

  icon?: LucideIcon;

  actions?: ReactNode;

  children?: ReactNode;

  className?: string;
}

export default function PageHeader({
  title,
  description,
  eyebrow,
  icon: Icon,
  actions,
  children,
  className = "",
}: PageHeaderProps) {
  return (
    <div className={`mb-8 ${className}`}>
      <div
        className="
          flex flex-col gap-5
          lg:flex-row lg:items-end
          lg:justify-between
        "
      >
        <div className="min-w-0">
          {Icon && (
            <div
              className="
                mb-5 flex size-14
                items-center justify-center
                rounded-2xl bg-primary-light
                text-primary
              "
            >
              <Icon
                size={26}
                strokeWidth={1.7}
                aria-hidden="true"
              />
            </div>
          )}

          {eyebrow && (
            <p className="eyebrow mb-3">
              {eyebrow}
            </p>
          )}

          <h1
            className="
              break-words text-3xl
              leading-tight sm:text-4xl
              xl:text-5xl
            "
          >
            {title}
          </h1>

          {description && (
            <p
              className="
                mt-4 max-w-2xl
                text-sm leading-7
                text-muted sm:text-base
              "
            >
              {description}
            </p>
          )}
        </div>

        {actions && (
          <div
            className="
              flex shrink-0 flex-wrap
              items-center gap-3
            "
          >
            {actions}
          </div>
        )}
      </div>

      {children && (
        <div className="mt-6">
          {children}
        </div>
      )}
    </div>
  );
}