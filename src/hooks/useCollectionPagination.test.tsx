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
  useCollectionPagination,
} from "./useCollectionPagination";

type Controller = ReturnType<
  typeof useCollectionPagination<number>
>;

function Harness({
  items,
  onReady,
}: {
  items: readonly number[];
  onReady: (value: Controller) => void;
}) {
  const controller =
    useCollectionPagination(items, 20);

  useLayoutEffect(() => {
    onReady(controller);
  }, [controller, onReady]);

  return null;
}

describe("useCollectionPagination", () => {
  let container: HTMLDivElement;
  let root: Root;
  let controller: Controller;

  const items = Array.from(
    { length: 53 },
    (_, index) => index + 1,
  );

  function render(
    collection: readonly number[] = items,
  ) {
    act(() => {
      root.render(
        <Harness
          items={collection}
          onReady={(value) => {
            controller = value;
          }}
        />,
      );
    });
  }

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);

    root = createRoot(container);
    render();
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it("uses the configured initial page size", () => {
    expect(controller.pagination.page).toBe(1);
    expect(controller.pagination.pageSize).toBe(20);
    expect(controller.pagination.totalPages).toBe(3);
    expect(controller.pagination.items).toEqual(
      items.slice(0, 20),
    );
  });

  it("navigates to another page", () => {
    act(() => controller.changePage(2));

    expect(controller.pagination.page).toBe(2);
    expect(controller.pagination.items).toEqual(
      items.slice(20, 40),
    );
  });

  it("handles a partially filled final page", () => {
    act(() => controller.changePage(3));

    expect(controller.pagination.items).toEqual(
      items.slice(40),
    );

    expect(controller.pagination.hasNextPage).toBe(false);
  });

  it("clamps requests beyond the final page", () => {
    act(() => controller.changePage(100));

    expect(controller.pagination.page).toBe(3);
  });

  it.each([0, -1, 1.5, NaN, Infinity])(
    "ignores invalid page %s",
    (page) => {
      act(() => controller.changePage(page));

      expect(controller.pagination.page).toBe(1);
    },
  );

  it("resets the page after a filter change", () => {
    act(() => controller.changePage(3));
    act(() => controller.resetPage());

    expect(controller.pagination.page).toBe(1);
  });

  it("resets the page when changing page size", () => {
    act(() => controller.changePage(3));
    act(() => controller.changePageSize(5));

    expect(controller.pagination.page).toBe(1);
    expect(controller.pagination.pageSize).toBe(5);
    expect(controller.pagination.totalPages).toBe(11);
  });

  it("preserves the page when page size is unchanged", () => {
    act(() => controller.changePage(2));
    act(() => controller.changePageSize(20));

    expect(controller.pagination.page).toBe(2);
  });

  it.each([0, -1, 7, 100, NaN])(
    "ignores unsupported page size %s",
    (pageSize) => {
      act(() => controller.changePageSize(pageSize));

      expect(controller.pagination.pageSize).toBe(20);
    },
  );

  it("clamps the page when results decrease", () => {
    act(() => controller.changePage(3));

    render(items.slice(0, 25));

    expect(controller.pagination.page).toBe(2);
    expect(controller.pagination.items).toEqual(
      items.slice(20, 25),
    );
  });

  it("does not restore an obsolete page when results grow", () => {
    act(() => controller.changePage(3));

    render(items.slice(0, 10));

    expect(controller.pagination.page).toBe(1);

    render(items);

    expect(controller.pagination.page).toBe(1);
  });

  it("handles an empty collection", () => {
    act(() => controller.changePage(3));

    render([]);

    expect(controller.pagination.page).toBe(1);
    expect(controller.pagination.totalPages).toBe(0);
    expect(controller.pagination.items).toEqual([]);
  });

  it("reveals an item on another page", () => {
    let found = false;

    act(() => {
      found = controller.revealItem(
        (item) => item === 45,
      );
    });

    expect(found).toBe(true);
    expect(controller.pagination.page).toBe(3);
    expect(controller.pagination.items).toContain(45);
  });

  it("uses the current page size when revealing an item", () => {
    act(() => controller.changePageSize(5));

    act(() => {
      controller.revealItem((item) => item === 17);
    });

    expect(controller.pagination.page).toBe(4);
    expect(controller.pagination.items).toContain(17);
  });

  it("preserves the page when an item cannot be found", () => {
    act(() => controller.changePage(2));

    let found = true;

    act(() => {
      found = controller.revealItem(
        (item) => item === 999,
      );
    });

    expect(found).toBe(false);
    expect(controller.pagination.page).toBe(2);
  });

  it("retains full collection totals across pages", () => {
    act(() => controller.changePage(3));

    expect(controller.pagination.totalItems).toBe(53);
    expect(controller.pagination.items).toHaveLength(13);
  });
});
