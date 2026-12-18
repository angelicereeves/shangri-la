// @vitest-environment jsdom

import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import {
  DEFAULT_SECTION_SCROLL_OFFSET,
  getSectionScrollBehavior,
  isSectionStartVisible,
  scrollToSection,
} from "./scrollToSection";

function createTarget(top = 1200) {
  const target = document.createElement("section");

  document.body.appendChild(target);

  const scrollIntoView = vi.fn();

  Object.defineProperty(target, "scrollIntoView", {
    configurable: true,
    value: scrollIntoView,
  });

  vi.spyOn(
    target,
    "getBoundingClientRect",
  ).mockReturnValue({
    x: 0,
    y: top,
    top,
    left: 0,
    right: 500,
    bottom: top + 400,
    width: 500,
    height: 400,
    toJSON: () => ({}),
  });

  const focus = vi.spyOn(target, "focus");

  return {
    target,
    scrollIntoView,
    focus,
  };
}

function mockReducedMotion(matches: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn().mockReturnValue({
      matches,
      media: "(prefers-reduced-motion: reduce)",
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }),
  );
}

beforeEach(() => {
  mockReducedMotion(false);
  vi.stubGlobal("innerHeight", 800);
});

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("Section scrolling behavior", () => {
  it("uses smooth scrolling by default", () => {
    expect(
      getSectionScrollBehavior(false),
    ).toBe("smooth");
  });

  it("respects reduced-motion preferences", () => {
    expect(
      getSectionScrollBehavior(true),
    ).toBe("instant");
  });

  it("preserves explicitly requested behavior", () => {
    expect(
      getSectionScrollBehavior(false, "instant"),
    ).toBe("instant");
  });

  it("overrides smooth behavior for reduced motion", () => {
    expect(
      getSectionScrollBehavior(true, "smooth"),
    ).toBe("instant");
  });
});

describe("Section visibility", () => {
  it.each([
    [112, true],
    [200, true],
    [500, true],
    [720, true],
    [721, false],
    [111, false],
    [-100, false],
    [900, false],
  ])(
    "evaluates visibility at position %i",
    (top, expected) => {
      expect(
        isSectionStartVisible(top, 800, 112),
      ).toBe(expected);
    },
  );
});

describe("scrollToSection", () => {
  it("ignores a missing destination", () => {
    expect(scrollToSection(null)).toBe(false);
  });

  it("ignores a detached destination", () => {
    expect(
      scrollToSection(
        document.createElement("div"),
      ),
    ).toBe(false);
  });

  it("scrolls to an offscreen destination", () => {
    const { target, scrollIntoView } =
      createTarget();

    expect(scrollToSection(target)).toBe(true);

    expect(scrollIntoView).toHaveBeenCalledWith({
      behavior: "smooth",
      block: "start",
      inline: "nearest",
    });
  });

  it("scrolls to destinations above the viewport", () => {
    const { target, scrollIntoView } =
      createTarget(-500);

    scrollToSection(target);

    expect(scrollIntoView).toHaveBeenCalledTimes(1);
  });

  it("avoids scrolling when already visible", () => {
    const { target, scrollIntoView } =
      createTarget(250);

    scrollToSection(target);

    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it("supports forced scrolling", () => {
    const { target, scrollIntoView } =
      createTarget(250);

    scrollToSection(target, { force: true });

    expect(scrollIntoView).toHaveBeenCalledTimes(1);
  });

  it("moves focus without causing a separate scroll", () => {
    const { target, focus } = createTarget();

    scrollToSection(target);

    expect(focus).toHaveBeenCalledWith({
      preventScroll: true,
    });

    expect(
      target.getAttribute("tabindex"),
    ).toBe("-1");
  });

  it("supports scrolling without changing focus", () => {
    const { target, focus, scrollIntoView } =
      createTarget();

    scrollToSection(target, { focus: false });

    expect(focus).not.toHaveBeenCalled();
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
  });

  it("preserves an existing tabindex", () => {
    const { target } = createTarget();

    target.setAttribute("tabindex", "0");

    scrollToSection(target);

    expect(
      target.getAttribute("tabindex"),
    ).toBe("0");
  });

  it("uses the default header offset", () => {
    const { target, scrollIntoView } =
      createTarget();

    scrollIntoView.mockImplementation(() => {
      expect(target.style.scrollMarginTop).toBe(
        `${DEFAULT_SECTION_SCROLL_OFFSET}px`,
      );
    });

    scrollToSection(target);
  });

  it("supports a custom header offset", () => {
    const { target, scrollIntoView } =
      createTarget();

    scrollIntoView.mockImplementation(() => {
      expect(target.style.scrollMarginTop).toBe(
        "160px",
      );
    });

    scrollToSection(target, { offset: 160 });
  });

  it("restores existing scroll-margin styles", () => {
    const { target } = createTarget();

    target.style.scrollMarginTop = "24px";

    scrollToSection(target);

    expect(target.style.scrollMarginTop).toBe("24px");
  });

  it("uses instant scrolling for reduced motion", () => {
    mockReducedMotion(true);

    const { target, scrollIntoView } =
      createTarget();

    scrollToSection(target);

    expect(scrollIntoView).toHaveBeenCalledWith({
      behavior: "instant",
      block: "start",
      inline: "nearest",
    });
  });
});
