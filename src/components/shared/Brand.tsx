import Link from "next/link";
import { Leaf } from "lucide-react";

import GuardedLink from "@/components/shared/GuardedLink";

interface BrandProps {
  light?: boolean;
  showTagline?: boolean;
  href?: string;
  guarded?: boolean;
  onNavigationComplete?: () => void;
}

export default function Brand({
  light = false,
  showTagline = false,
  href = "/",
  guarded = false,
  onNavigationComplete,
}: BrandProps) {
  const content = (
    <>
      <div
        className={`
          flex size-11 shrink-0 items-center
          justify-center rounded-2xl
          ${
            light
              ? "bg-white/15 text-white"
              : "theme-gradient text-white"
          }
        `}
      >
        <Leaf size={24} strokeWidth={1.8} />
      </div>

      <div>
        <span
          className={`
            block font-heading text-xl
            font-semibold tracking-tight
            ${light ? "text-white" : "text-foreground"}
          `}
        >
          Shangri-La
        </span>

        {showTagline && (
          <span
            className={`
              block text-[10px] font-medium
              uppercase tracking-[0.18em]
              ${light ? "text-white/70" : "text-muted"}
            `}
          >
            Your personal sanctuary
          </span>
        )}
      </div>
    </>
  );

  if (guarded) {
    return (
      <GuardedLink
        href={href}
        onNavigationComplete={onNavigationComplete}
        className="inline-flex items-center gap-3"
        aria-label="Shangri-La home"
      >
        {content}
      </GuardedLink>
    );
  }

  return (
    <Link
      href={href}
      className="inline-flex items-center gap-3"
      aria-label="Shangri-La home"
    >
      {content}
    </Link>
  );
}