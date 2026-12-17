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
  useConfirmedAction,
} from "./useConfirmedAction";

type Controller =
  ReturnType<typeof useConfirmedAction>;

interface Props {
  allowed: boolean;
  identity: string;
  unresolved: () => boolean;
  onController: (controller: Controller) => void;
}

function Harness({
  allowed,
  identity,
  unresolved,
  onController,
}: Props) {
  const controller = useConfirmedAction(
    allowed,
    unresolved,
    identity,
  );

  useLayoutEffect(() => {
    onController(controller);
  }, [controller, onController]);

  return null;
}

describe("useConfirmedAction", () => {
  let container: HTMLDivElement;
  let root: Root;
  let controller: Controller;
  let unresolved: boolean;

  const request = {
    title: "Confirm action?",
    description: "Confirm this operation.",
  };

  function render(
    allowed = true,
    identity = "entity:1",
  ) {
    act(() => {
      root.render(
        <Harness
          allowed={allowed}
          identity={identity}
          unresolved={() => unresolved}
          onController={(value) => {
            controller = value;
          }}
        />,
      );
    });
  }

  function begin() {
    let result!: Promise<boolean>;

    act(() => {
      result = controller.confirmAction(request);
    });

    return result;
  }

  async function approve() {
    await act(async () => {
      controller.confirmation.confirm();
    });
  }

  beforeEach(() => {
    unresolved = false;
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    render();
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it("allows a confirmed current action", async () => {
    const result = begin();

    await approve();

    expect(await result).toBe(true);
  });

  it("rejects a cancelled confirmation", async () => {
    const result = begin();

    await act(async () => {
      controller.confirmation.cancel();
    });

    expect(await result).toBe(false);
  });

  it("rejects an initially unavailable action", async () => {
    render(false);

    expect(await begin()).toBe(false);
  });

  it("rejects an initially unresolved operation", async () => {
    unresolved = true;

    expect(await begin()).toBe(false);
  });

  it("rejects overlapping confirmation requests", async () => {
    const first = begin();
    const second = begin();

    expect(await second).toBe(false);

    await approve();

    expect(await first).toBe(true);
  });

  it("rejects an action that becomes unavailable", async () => {
    const result = begin();

    render(false);

    await approve();

    expect(await result).toBe(false);
  });

  it("rejects a changed entity version", async () => {
    const result = begin();

    render(true, "entity:2");

    await approve();

    expect(await result).toBe(false);
  });

  it("rejects a different action identity", async () => {
    const result = begin();

    render(true, "different-entity:1");

    await approve();

    expect(await result).toBe(false);
  });

  it("rejects an operation started during confirmation", async () => {
    const result = begin();

    unresolved = true;

    await approve();

    expect(await result).toBe(false);
  });

  it("rejects confirmation after unmount", async () => {
    const result = begin();

    act(() => {
      root.render(null);
    });

    expect(await result).toBe(false);
  });

  it("allows another confirmation after cancellation", async () => {
    const first = begin();

    await act(async () => {
      controller.confirmation.cancel();
    });

    expect(await first).toBe(false);

    const second = begin();

    await approve();

    expect(await second).toBe(true);
  });
});
