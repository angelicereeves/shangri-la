// @vitest-environment jsdom

import {
  act,
  type ReactNode,
} from "react";

import {
  createRoot,
  type Root,
} from "react-dom/client";

import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import {
  useScrollToSection,
} from "./useScrollToSection";

const mocks = vi.hoisted(() => ({
  scrollToSection: vi.fn(() => true),
}));

vi.mock("@/lib/utils/scrollToSection", () => ({
  DEFAULT_SECTION_SCROLL_OFFSET: 112,
  scrollToSection: mocks.scrollToSection,
}));

interface HarnessProps {
  trigger: string | null;
  enabled?: boolean;
  scrollOnMount?: boolean;
  children?: ReactNode;
}

function Harness({
  trigger,
  enabled = true,
  scrollOnMount = true,
  children,
}: HarnessProps) {
  const { ref } =
    useScrollToSection<HTMLDivElement>(
      trigger,
      { enabled, scrollOnMount },
    );

  return (
    <div ref={ref}>
      {children}
    </div>
  );
}

let container: HTMLDivElement;
let root: Root | null;

let nextFrameId: number;

let frames: Map<
  number,
  FrameRequestCallback
>;

function flushFrame() {
  const currentFrames = [...frames.values()];

  frames.clear();

  act(() => {
    for (const callback of currentFrames) {
      callback(0);
    }
  });
}

function flushScroll() {
  flushFrame();
  flushFrame();
}

function render(props: HarnessProps) {
  act(() => {
    root?.render(<Harness {...props} />);
  });
}

beforeEach(() => {
  vi.stubGlobal(
    "IS_REACT_ACT_ENVIRONMENT",
    true,
  );

  mocks.scrollToSection.mockClear();

  nextFrameId = 0;
  frames = new Map();

  vi.stubGlobal(
    "requestAnimationFrame",
    (callback: FrameRequestCallback) => {
      nextFrameId += 1;
      frames.set(nextFrameId, callback);

      return nextFrameId;
    },
  );

  vi.stubGlobal(
    "cancelAnimationFrame",
    (id: number) => {
      frames.delete(id);
    },
  );

  container = document.createElement("div");

  document.body.appendChild(container);

  root = createRoot(container);
});

afterEach(() => {
  if (root) {
    act(() => root?.unmount());
  }

  root = null;

  container.remove();

  vi.unstubAllGlobals();
});

describe("useScrollToSection", () => {

  it("does not scroll on initial mount when configured", () => {
    render({
      trigger: "overview",
      scrollOnMount: false,
    });

    flushScroll();

    expect(mocks.scrollToSection).not.toHaveBeenCalled();
  });

  it("scrolls after navigation when initial scrolling is disabled", () => {
    render({
      trigger: "overview",
      scrollOnMount: false,
    });

    flushScroll();

    render({
      trigger: "learning",
      scrollOnMount: false,
    });

    flushScroll();

    expect(mocks.scrollToSection).toHaveBeenCalledTimes(1);
  });

  it("scrolls when returning to the initial destination", () => {
    render({
      trigger: "overview",
      scrollOnMount: false,
    });

    flushScroll();

    render({
      trigger: "learning",
      scrollOnMount: false,
    });

    flushScroll();

    render({
      trigger: "overview",
      scrollOnMount: false,
    });

    flushScroll();

    expect(mocks.scrollToSection).toHaveBeenCalledTimes(2);
  });

  it("scrolls after the destination is rendered", () => {
    render({ trigger: "learning-1" });

    expect(
      mocks.scrollToSection,
    ).not.toHaveBeenCalled();

    flushScroll();

    expect(
      mocks.scrollToSection,
    ).toHaveBeenCalledTimes(1);

    expect(
      mocks.scrollToSection.mock.calls.length,
    ).toBe(1);
  });

  it("does not scroll without a trigger", () => {
    render({ trigger: null });

    flushScroll();

    expect(
      mocks.scrollToSection,
    ).not.toHaveBeenCalled();
  });

  it("does not scroll when disabled", () => {
    render({
      trigger: "learning-1",
      enabled: false,
    });

    flushScroll();

    expect(
      mocks.scrollToSection,
    ).not.toHaveBeenCalled();
  });

  it("does not repeat scrolling on ordinary rerenders", () => {
    render({
      trigger: "learning-1",
      children: "Original information",
    });

    flushScroll();

    render({
      trigger: "learning-1",
      children: "Updated information",
    });

    flushScroll();

    expect(
      mocks.scrollToSection,
    ).toHaveBeenCalledTimes(1);
  });

  it("scrolls when a different destination is selected", () => {
    render({ trigger: "learning-1" });

    flushScroll();

    render({ trigger: "learning-2" });

    flushScroll();

    expect(
      mocks.scrollToSection,
    ).toHaveBeenCalledTimes(2);
  });

  it("cancels a superseded scroll request", () => {
    render({ trigger: "learning-1" });

    render({ trigger: "learning-2" });

    flushScroll();

    expect(
      mocks.scrollToSection,
    ).toHaveBeenCalledTimes(1);
  });

  it("cancels scheduled scrolling on unmount", () => {
    render({ trigger: "learning-1" });

    act(() => root?.unmount());

    root = null;

    flushScroll();

    expect(
      mocks.scrollToSection,
    ).not.toHaveBeenCalled();
  });

  it("cancels the second animation frame on unmount", () => {
    render({ trigger: "learning-1" });

    flushFrame();

    act(() => root?.unmount());

    root = null;

    flushFrame();

    expect(
      mocks.scrollToSection,
    ).not.toHaveBeenCalled();
  });
});
