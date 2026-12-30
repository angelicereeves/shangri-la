// @vitest-environment jsdom

import {
  act,
  useLayoutEffect,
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
} from "vitest";

import {
  useCollaborativeSubmissionGuard,
} from "./useCollaborativeSubmissionGuard";

describe("useCollaborativeSubmissionGuard", () => {
  let container: HTMLDivElement;
  let root: Root;
  let mounted: boolean;

  let validate:
    | ((fingerprint: string) => boolean)
    | undefined;

  function Harness({
    eligible,
    fingerprint,
  }: {
    eligible: boolean;
    fingerprint: string;
  }) {
    const guard = useCollaborativeSubmissionGuard(
      eligible,
      fingerprint,
    );

    useLayoutEffect(() => {
      validate = guard;
    }, [guard]);

    return null;
  }

  async function render(
    eligible: boolean,
    fingerprint: string,
  ) {
    await act(async () => {
      root.render(
        <Harness
          eligible={eligible}
          fingerprint={fingerprint}
        />,
      );
    });
  }

  beforeEach(() => {
    Object.assign(globalThis, {
      IS_REACT_ACT_ENVIRONMENT: true,
    });

    container = document.createElement("div");
    document.body.appendChild(container);

    root = createRoot(container);
    mounted = true;
    validate = undefined;
  });

  afterEach(async () => {
    if (mounted) {
      await act(async () => {
        root.unmount();
      });
    }

    container.remove();

    Reflect.deleteProperty(
      globalThis,
      "IS_REACT_ACT_ENVIRONMENT",
    );
  });

  it("allows an eligible unchanged submission", async () => {
    await render(true, "original");

    expect(validate?.("original")).toBe(true);
  });

  it("rejects an ineligible submission", async () => {
    await render(false, "original");

    expect(validate?.("original")).toBe(false);
  });

  it("rejects a mismatched fingerprint", async () => {
    await render(true, "original");

    expect(validate?.("different")).toBe(false);
  });

  it("invalidates a captured submission after eligibility changes", async () => {
    await render(true, "original");

    const captured = validate!;

    await render(false, "original");

    expect(captured("original")).toBe(false);
  });

  it("invalidates a captured submission after resource changes", async () => {
    await render(true, "original");

    const captured = validate!;

    await render(true, "updated");

    expect(captured("original")).toBe(false);
    expect(captured("updated")).toBe(true);
  });

  it("allows an unchanged submission after eligibility is restored", async () => {
    await render(true, "original");

    const captured = validate!;

    await render(false, "original");

    expect(captured("original")).toBe(false);

    await render(true, "original");

    expect(captured("original")).toBe(true);
  });

  it("retains a stable validation callback across renders", async () => {
    await render(true, "original");

    const captured = validate;

    await render(false, "updated");

    expect(validate).toBe(captured);
  });

  it("rejects a captured submission after unmounting", async () => {
    await render(true, "original");

    const captured = validate!;

    await act(async () => {
      root.unmount();
    });

    mounted = false;

    expect(captured("original")).toBe(false);
  });
});
