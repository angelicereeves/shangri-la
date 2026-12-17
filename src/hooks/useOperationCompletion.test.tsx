// @vitest-environment jsdom

import {
  StrictMode,
  act,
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
  useOperationCompletion,
  type OperationCompletionOptions,
} from "./useOperationCompletion";

function Harness(props: OperationCompletionOptions) {
  const completed = useOperationCompletion(props);

  return (
    <div>
      {completed ? "Completed" : "Editing"}
    </div>
  );
}

describe("useOperationCompletion", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  function render(
    props: OperationCompletionOptions,
    strict = false,
  ) {
    act(() => {
      root.render(
        strict ? (
          <StrictMode>
            <Harness {...props} />
          </StrictMode>
        ) : (
          <Harness {...props} />
        ),
      );
    });
  }

  it("does not complete without a submitted operation", () => {
    const onComplete = vi.fn();

    render({
      operationId: null,
      completedOperationId: null,
      onComplete,
    });

    expect(onComplete).not.toHaveBeenCalled();
    expect(container.textContent).toBe("Editing");
  });

  it("ignores an unrelated successful operation", () => {
    const onComplete = vi.fn();

    render({
      operationId: "operation-a",
      completedOperationId: "operation-b",
      onComplete,
    });

    expect(onComplete).not.toHaveBeenCalled();
    expect(container.textContent).toBe("Editing");
  });

  it("completes when the exact operation succeeds", () => {
    const onComplete = vi.fn();

    render({
      operationId: "operation-a",
      completedOperationId: null,
      onComplete,
    });

    expect(onComplete).not.toHaveBeenCalled();

    render({
      operationId: "operation-a",
      completedOperationId: "operation-a",
      onComplete,
    });

    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(container.textContent).toBe("Completed");
  });

  it("does not acknowledge the same operation twice", () => {
    const onComplete = vi.fn();

    const props = {
      operationId: "operation-a",
      completedOperationId: "operation-a",
      onComplete,
    };

    render(props);
    render(props);
    render(props);

    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it("does not repeat completion when the callback changes", () => {
    const first = vi.fn();
    const second = vi.fn();

    render({
      operationId: "operation-a",
      completedOperationId: "operation-a",
      onComplete: first,
    });

    render({
      operationId: "operation-a",
      completedOperationId: "operation-a",
      onComplete: second,
    });

    expect(first).toHaveBeenCalledTimes(1);
    expect(second).not.toHaveBeenCalled();
  });

  it("acknowledges a subsequent successful operation", () => {
    const onComplete = vi.fn();

    render({
      operationId: "operation-a",
      completedOperationId: "operation-a",
      onComplete,
    });

    render({
      operationId: "operation-b",
      completedOperationId: "operation-a",
      onComplete,
    });

    expect(onComplete).toHaveBeenCalledTimes(1);

    render({
      operationId: "operation-b",
      completedOperationId: "operation-b",
      onComplete,
    });

    expect(onComplete).toHaveBeenCalledTimes(2);
  });

  it("preserves editing until a retried operation succeeds", () => {
    const onComplete = vi.fn();

    const pending = {
      operationId: "retry-operation",
      completedOperationId: null,
      onComplete,
    };

    render(pending);
    render(pending);
    render(pending);

    expect(onComplete).not.toHaveBeenCalled();

    render({
      ...pending,
      completedOperationId: "retry-operation",
    });

    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it("acknowledges completion once under Strict Mode", () => {
    const onComplete = vi.fn();

    render(
      {
        operationId: "operation-a",
        completedOperationId: "operation-a",
        onComplete,
      },
      true,
    );

    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it("does not complete an unresolved operation on unmount", () => {
    const onComplete = vi.fn();

    render({
      operationId: "operation-a",
      completedOperationId: null,
      onComplete,
    });

    act(() => {
      root.render(null);
    });

    expect(onComplete).not.toHaveBeenCalled();
  });
});
