"use client";

import {
  useCallback,
  useEffect,
  useRef,
} from "react";

import {
  DEFAULT_SECTION_SCROLL_OFFSET,
  scrollToSection,
  type ScrollToSectionOptions,
} from "@/lib/utils/scrollToSection";

interface UseScrollToSectionOptions
  extends ScrollToSectionOptions {
  enabled?: boolean;
  onScrolled?: () => void;
}

export function useScrollToSection<
  Element extends HTMLElement = HTMLElement,
>(
  trigger: string | number | boolean | null,
  {
    enabled = true,
    focus = true,
    force = false,
    offset = DEFAULT_SECTION_SCROLL_OFFSET,
    behavior = "smooth",
    onScrolled,
  }: UseScrollToSectionOptions = {},
) {
  const ref = useRef<Element | null>(null);

  const onScrolledRef = useRef(onScrolled);

  useEffect(() => {
    onScrolledRef.current = onScrolled;
  }, [onScrolled]);

  const scroll = useCallback(
    (overrides: ScrollToSectionOptions = {}) =>
      scrollToSection(ref.current, {
        focus,
        force,
        offset,
        behavior,
        ...overrides,
      }),
    [focus, force, offset, behavior],
  );

  useEffect(() => {
    if (
      !enabled ||
      trigger === null ||
      trigger === false
    ) {
      return;
    }

    let secondFrame: number | null = null;

    const firstFrame =
      window.requestAnimationFrame(() => {
        secondFrame =
          window.requestAnimationFrame(() => {
            if (scroll()) {
              onScrolledRef.current?.();
            }
          });
      });

    return () => {
      window.cancelAnimationFrame(firstFrame);

      if (secondFrame !== null) {
        window.cancelAnimationFrame(secondFrame);
      }
    };
  }, [enabled, trigger, scroll]);

  return {
    ref,
    scroll,
  };
}
