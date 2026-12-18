export interface ScrollToSectionOptions {
  focus?: boolean;
  force?: boolean;
  offset?: number;
  behavior?: ScrollBehavior;
}

export const DEFAULT_SECTION_SCROLL_OFFSET = 112;

export function getSectionScrollBehavior(
  prefersReducedMotion: boolean,
  requestedBehavior: ScrollBehavior = "smooth",
): ScrollBehavior {
  return prefersReducedMotion
    ? "instant"
    : requestedBehavior;
}

export function isSectionStartVisible(
  top: number,
  viewportHeight: number,
  offset: number,
): boolean {
  return (
    top >= offset &&
    top <= viewportHeight - 80
  );
}

export function scrollToSection(
  target: HTMLElement | null,
  {
    focus = true,
    force = false,
    offset = DEFAULT_SECTION_SCROLL_OFFSET,
    behavior = "smooth",
  }: ScrollToSectionOptions = {},
): boolean {
  if (
    typeof window === "undefined" ||
    !target ||
    !target.isConnected
  ) {
    return false;
  }

  const reducedMotion =
    typeof window.matchMedia === "function" &&
    window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

  const effectiveBehavior =
    getSectionScrollBehavior(
      reducedMotion,
      behavior,
    );

  const previousScrollMargin =
    target.style.scrollMarginTop;

  target.style.scrollMarginTop = `${offset}px`;

  try {
    if (focus) {
      if (!target.hasAttribute("tabindex")) {
        target.setAttribute("tabindex", "-1");
      }

      target.focus({
        preventScroll: true,
      });
    }

    const bounds = target.getBoundingClientRect();

    if (
      force ||
      !isSectionStartVisible(
        bounds.top,
        window.innerHeight,
        offset,
      )
    ) {
      target.scrollIntoView({
        behavior: effectiveBehavior,
        block: "start",
        inline: "nearest",
      });
    }

    return true;
  } finally {
    target.style.scrollMarginTop =
      previousScrollMargin;
  }
}
