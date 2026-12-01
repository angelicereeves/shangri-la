import type {
  LucideIcon,
} from "lucide-react";

interface OnboardingStepHeaderProps {
  title: string;

  description?: string;

  eyebrow?: string;

  icon?: LucideIcon;

  optional?: boolean;
}

export default function OnboardingStepHeader({
  title,
  description,
  eyebrow,
  icon: Icon,
  optional = false,
}: OnboardingStepHeaderProps) {
  return (
    <header className="mb-9 sm:mb-12">
      {Icon && (
        <div className="mb-6 flex size-16 items-center justify-center rounded-2xl bg-primary-light text-primary">
          <Icon
            size={30}
            strokeWidth={1.8}
          />
        </div>
      )}

      {(eyebrow || optional) && (
        <div className="mb-4 flex flex-wrap items-center gap-3">
          {eyebrow && (
            <span className="eyebrow">
              {eyebrow}
            </span>
          )}

          {optional && (
            <span className="rounded-full border border-border bg-surface px-3 py-1 text-xs font-medium text-muted">
              Optional
            </span>
          )}
        </div>
      )}

      <h1
        id="onboarding-step-title"
        tabIndex={-1}
        className="max-w-3xl text-4xl outline-none sm:text-5xl"
      >
        {title}
      </h1>

      {description && (
        <p className="mt-4 max-w-2xl text-base leading-7 text-muted sm:text-lg">
          {description}
        </p>
      )}
    </header>
  );
}