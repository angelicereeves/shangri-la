"use client";

import type { ReactNode } from "react";

import {
  useScrollToSection,
} from "@/hooks/useScrollToSection";

import {
  DEFAULT_SECTION_SCROLL_OFFSET,
} from "@/lib/utils/scrollToSection";

interface ScrollSectionProps {
  children: ReactNode;
  trigger: string | number | boolean | null;
  id?: string;
  className?: string;
  label?: string;
  enabled?: boolean;
  scrollOnMount?: boolean;
  focus?: boolean;
  force?: boolean;
  offset?: number;
  onScrolled?: () => void;
}

export default function ScrollSection({
  children,
  trigger,
  id,
  className,
  label,
  enabled = true,
  scrollOnMount = true,
  focus = true,
  force = false,
  offset = DEFAULT_SECTION_SCROLL_OFFSET,
  onScrolled,
}: ScrollSectionProps) {
  const { ref } =
    useScrollToSection<HTMLDivElement>(
      trigger,
      {
        enabled,
        scrollOnMount,
        focus,
        force,
        offset,
        onScrolled,
      },
    );

  return (
    <div
      ref={ref}
      id={id}
      tabIndex={-1}
      role={label ? "region" : undefined}
      aria-label={label}
      className={className}
    >
      {children}
    </div>
  );
}
