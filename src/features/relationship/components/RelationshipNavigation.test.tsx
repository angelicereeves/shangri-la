// @vitest-environment jsdom

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import RelationshipNavigation, {
  relationshipSections,
} from "./RelationshipNavigation";

describe("RelationshipNavigation", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });

    container.remove();
  });

  it("renders every section in a wrapping grid without horizontal scrolling", async () => {
    await act(async () => {
      root.render(
        <RelationshipNavigation
          activeSection="overview"
          onChange={vi.fn()}
        />,
      );
    });

    const navigation = container.querySelector("nav");

    expect(navigation).not.toBeNull();
    expect(navigation?.className).toContain("grid-cols-2");
    expect(navigation?.className).toContain("sm:grid-cols-5");
    expect(navigation?.className).not.toContain("overflow-x-auto");
    expect(navigation?.querySelectorAll("button")).toHaveLength(
      relationshipSections.length,
    );

    for (const section of relationshipSections) {
      expect(navigation?.textContent).toContain(section.label);
    }
  });

  it("keeps the active state and section change behavior", async () => {
    const onChange = vi.fn();

    await act(async () => {
      root.render(
        <RelationshipNavigation
          activeSection="overview"
          onChange={onChange}
        />,
      );
    });

    const sharingButton = Array.from(
      container.querySelectorAll("button"),
    ).find((button) => button.textContent?.includes("Sharing"));

    expect(sharingButton?.getAttribute("aria-current")).toBeNull();

    await act(async () => {
      sharingButton?.click();
    });

    expect(onChange).toHaveBeenCalledWith("sharing");
  });
});
