import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

import type {
  DocumentReference,
  Transaction,
} from "firebase-admin/firestore";

vi.mock("server-only", () => ({}));

import {
  createGrowthWriteBuffer,
} from "./growthWriteBuffer";

const ROOT = "users/owner-a/growthSkills";

function reference(id = "skill-a"): DocumentReference {
  return {
    id,
    path: `${ROOT}/${id}`,
  } as DocumentReference;
}

function fixture() {
  const transaction = {
    create: vi.fn(),
    set: vi.fn(),
    delete: vi.fn(),
    get: vi.fn(),
  };

  const nativeTransaction =
    transaction as unknown as Transaction;

  const authorize = vi.fn();

  const buffer = createGrowthWriteBuffer(
    nativeTransaction,
    authorize,
  );

  return {
    transaction,
    nativeTransaction,
    authorize,
    buffer,
  };
}

describe("Growth deferred write buffer", () => {
  it("defers replacement writes until application", () => {
    const f = fixture();
    const ref = reference();

    f.buffer.set(ref, { version: 2 });

    expect(f.transaction.set).not.toHaveBeenCalled();

    const prepared = f.buffer.prepare();

    expect(prepared.writeCount).toBe(1);
    expect(f.transaction.set).not.toHaveBeenCalled();

    prepared.apply(f.nativeTransaction);

    expect(f.transaction.set)
      .toHaveBeenCalledExactlyOnceWith(
        ref,
        { version: 2 },
      );
  });

  it("preserves create-only semantics", () => {
    const f = fixture();
    const ref = reference();

    f.buffer.create(ref, { version: 1 });

    const prepared = f.buffer.prepare();

    expect(f.transaction.create).not.toHaveBeenCalled();

    prepared.apply(f.nativeTransaction);

    expect(f.transaction.create)
      .toHaveBeenCalledExactlyOnceWith(
        ref,
        { version: 1 },
      );

    expect(f.transaction.set).not.toHaveBeenCalled();
  });

  it("preserves staged write order", () => {
    const f = fixture();

    f.buffer.create(reference("child-a"), {
      version: 1,
    });

    f.buffer.set(reference("parent-a"), {
      version: 2,
    });

    const prepared = f.buffer.prepare();

    expect(prepared.writeCount).toBe(2);

    expect(
      prepared.inspect().map((write) => write.kind),
    ).toEqual(["create", "set"]);

    prepared.apply(f.nativeTransaction);

    expect(
      f.transaction.create.mock.invocationCallOrder[0],
    ).toBeLessThan(
      f.transaction.set.mock.invocationCallOrder[0],
    );
  });

  it("supports an empty prepared operation", () => {
    const f = fixture();
    const prepared = f.buffer.prepare();

    expect(prepared.writeCount).toBe(0);
    expect(prepared.inspect()).toEqual([]);

    prepared.apply(f.nativeTransaction);

    expect(f.transaction.create).not.toHaveBeenCalled();
    expect(f.transaction.set).not.toHaveBeenCalled();
  });

  it("authorizes every staged write", () => {
    const f = fixture();
    const ref = reference();

    f.buffer.set(ref, { version: 2 });

    expect(f.authorize).toHaveBeenCalledExactlyOnceWith({
      kind: "set",
      reference: ref,
      data: { version: 2 },
    });
  });

  it("discards earlier writes when authorization fails", () => {
    const f = fixture();

    f.buffer.set(reference("allowed"), {
      version: 2,
    });

    f.authorize.mockImplementationOnce(() => {
      throw new Error("Unauthorized destination.");
    });

    expect(() =>
      f.buffer.set(reference("forbidden"), {
        version: 2,
      }),
    ).toThrow("Unauthorized destination.");

    expect(() => f.buffer.prepare()).toThrow();

    expect(f.transaction.set).not.toHaveBeenCalled();
    expect(f.transaction.create).not.toHaveBeenCalled();
  });

  it.each([
    ["create", "create"],
    ["create", "set"],
    ["set", "create"],
    ["set", "set"],
  ] as const)(
    "rejects duplicate destinations: %s followed by %s",
    (first, second) => {
      const f = fixture();

      f.buffer[first](reference(), { version: 1 });

      expect(() =>
        f.buffer[second](reference(), {
          version: 2,
        }),
      ).toThrow("Duplicate staged Growth document write.");

      expect(() => f.buffer.prepare()).toThrow();

      expect(f.transaction.create).not.toHaveBeenCalled();
      expect(f.transaction.set).not.toHaveBeenCalled();
    },
  );

  it("rejects deletion and discards earlier writes", () => {
    const f = fixture();

    f.buffer.set(reference(), { version: 2 });

    expect(() => f.buffer.delete()).toThrow(
      "Collaborative Growth document deletion is prohibited.",
    );

    expect(() => f.buffer.prepare()).toThrow();

    expect(f.transaction.delete).not.toHaveBeenCalled();
    expect(f.transaction.set).not.toHaveBeenCalled();
  });

  it("protects staged data from caller mutation", () => {
    const f = fixture();

    const data = {
      version: 2,
      nested: { title: "Original" },
      tags: ["tag-a"],
    };

    f.buffer.set(reference(), data);

    data.version = 99;
    data.nested.title = "Modified";
    data.tags.push("tag-b");

    const prepared = f.buffer.prepare();

    expect(prepared.inspect()[0].data).toEqual({
      version: 2,
      nested: { title: "Original" },
      tags: ["tag-a"],
    });
  });

  it("protects staged data from authorization callback mutation", () => {
    const f = fixture();

    f.authorize.mockImplementationOnce((write) => {
      write.data.version = 99;
      write.data.nested.title = "Modified";
    });

    f.buffer.set(reference(), {
      version: 2,
      nested: { title: "Original" },
    });

    expect(
      f.buffer.prepare().inspect()[0].data,
    ).toEqual({
      version: 2,
      nested: { title: "Original" },
    });
  });

  it("protects staged data from inspection mutation", () => {
    const f = fixture();
    const ref = reference();

    f.buffer.set(ref, {
      version: 2,
      nested: { title: "Original" },
    });

    const prepared = f.buffer.prepare();

    const inspected = prepared.inspect();

    inspected[0].data.version = 99;
    inspected[0].data.nested.title = "Modified";

    prepared.apply(f.nativeTransaction);

    expect(f.transaction.set)
      .toHaveBeenCalledExactlyOnceWith(
        ref,
        {
          version: 2,
          nested: { title: "Original" },
        },
      );
  });

  it("discards writes when defensive copying fails", () => {
    const f = fixture();

    f.buffer.set(reference("valid"), {
      version: 2,
    });

    expect(() =>
      f.buffer.set(reference("invalid"), {
        unsupported: () => undefined,
      }),
    ).toThrow();

    expect(() => f.buffer.prepare()).toThrow();

    expect(f.transaction.set).not.toHaveBeenCalled();
  });

  it("rejects application to a different transaction", () => {
    const f = fixture();
    const unrelated = fixture();

    f.buffer.set(reference(), { version: 2 });

    const prepared = f.buffer.prepare();

    expect(() =>
      prepared.apply(unrelated.nativeTransaction),
    ).toThrow("Growth writes belong to another transaction.");

    expect(unrelated.transaction.set)
      .not.toHaveBeenCalled();

    prepared.apply(f.nativeTransaction);

    expect(f.transaction.set).toHaveBeenCalledTimes(1);
  });

  it("rejects repeated application", () => {
    const f = fixture();

    f.buffer.set(reference(), { version: 2 });

    const prepared = f.buffer.prepare();

    prepared.apply(f.nativeTransaction);

    expect(() =>
      prepared.apply(f.nativeTransaction),
    ).toThrow(
      "Growth writes cannot be applied more than once.",
    );

    expect(f.transaction.set).toHaveBeenCalledTimes(1);
  });

  it("rejects repeated preparation", () => {
    const f = fixture();

    f.buffer.prepare();

    expect(() => f.buffer.prepare()).toThrow();
  });

  it("rejects late writes after preparation", () => {
    const f = fixture();

    f.buffer.prepare();

    expect(() =>
      f.buffer.set(reference(), { version: 2 }),
    ).toThrow();

    expect(() =>
      f.buffer.create(reference(), { version: 1 }),
    ).toThrow();

    expect(() => f.buffer.delete()).toThrow();
  });

  it("rejects late writes after application", () => {
    const f = fixture();

    f.buffer.prepare().apply(f.nativeTransaction);

    expect(() =>
      f.buffer.set(reference(), { version: 2 }),
    ).toThrow();

    expect(() =>
      f.buffer.create(reference(), { version: 1 }),
    ).toThrow();
  });

  it("rejects inspection after application", () => {
    const f = fixture();
    const prepared = f.buffer.prepare();

    prepared.apply(f.nativeTransaction);

    expect(() => prepared.inspect()).toThrow();
  });

  it("supports explicit discard before preparation", () => {
    const f = fixture();

    f.buffer.set(reference(), { version: 2 });

    f.buffer.discard();

    expect(() => f.buffer.prepare()).toThrow();

    expect(f.transaction.set).not.toHaveBeenCalled();
  });

  it("supports explicit discard after preparation", () => {
    const f = fixture();

    f.buffer.set(reference(), { version: 2 });

    const prepared = f.buffer.prepare();

    f.buffer.discard();

    expect(() => prepared.inspect()).toThrow();

    expect(() =>
      prepared.apply(f.nativeTransaction),
    ).toThrow();

    expect(f.transaction.set).not.toHaveBeenCalled();
  });

  it("rejects discard after application", () => {
    const f = fixture();

    f.buffer.prepare().apply(f.nativeTransaction);

    expect(() => f.buffer.discard()).toThrow(
      "Applied Growth writes cannot be discarded.",
    );
  });

  it("does not permit application retry after a native write failure", () => {
    const f = fixture();

    f.buffer.set(reference(), { version: 2 });

    f.transaction.set.mockImplementationOnce(() => {
      throw new Error("Native transaction failure.");
    });

    const prepared = f.buffer.prepare();

    expect(() =>
      prepared.apply(f.nativeTransaction),
    ).toThrow("Native transaction failure.");

    expect(() =>
      prepared.apply(f.nativeTransaction),
    ).toThrow();

    expect(f.transaction.set).toHaveBeenCalledTimes(1);
  });

  it("keeps independent buffers isolated", () => {
    const first = fixture();
    const second = fixture();

    first.buffer.set(reference(), { version: 2 });
    second.buffer.set(reference(), { version: 5 });

    first.buffer.discard();

    const prepared = second.buffer.prepare();

    expect(prepared.inspect()[0].data).toEqual({
      version: 5,
    });

    prepared.apply(second.nativeTransaction);

    expect(first.transaction.set).not.toHaveBeenCalled();
    expect(second.transaction.set).toHaveBeenCalledTimes(1);
  });
});
