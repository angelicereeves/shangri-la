import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
} from "vitest";

import {
  assertDistinctDirectories,
  assertSeparateDirectories,
  isSameOrNestedPath,
  resolveSafeDirectory,
} from "./paths.mjs";

let root;
let primary;
let backups;
let staging;

beforeEach(async () => {
  const temporaryDirectory = await fs.realpath(
    os.tmpdir(),
  );

  root = await fs.mkdtemp(
    path.join(
      temporaryDirectory,
      "shangri-la-paths-",
    ),
  );

  primary = path.join(root, "primary");
  backups = path.join(root, "backups");
  staging = path.join(root, "staging");

  await Promise.all([
    fs.mkdir(primary),
    fs.mkdir(backups),
    fs.mkdir(staging),
  ]);
});

afterEach(async () => {
  if (root) {
    await fs.rm(root, {
      recursive: true,
      force: true,
    });
  }
});

async function createDirectoryLink(target, link) {
  await fs.symlink(
    target,
    link,
    process.platform === "win32"
      ? "junction"
      : "dir",
  );
}

describe("isSameOrNestedPath", () => {
  it("recognizes identical paths", () => {
    expect(
      isSameOrNestedPath(primary, primary),
    ).toBe(true);
  });

  it("recognizes nested paths", () => {
    expect(
      isSameOrNestedPath(
        primary,
        path.join(primary, "nested"),
      ),
    ).toBe(true);
  });

  it("recognizes deeply nested paths", () => {
    expect(
      isSameOrNestedPath(
        primary,
        path.join(primary, "one", "two", "three"),
      ),
    ).toBe(true);
  });

  it("does not classify siblings as nested", () => {
    expect(
      isSameOrNestedPath(primary, backups),
    ).toBe(false);
  });

  it("does not confuse matching name prefixes", () => {
    expect(
      isSameOrNestedPath(
        primary,
        `${primary}-backup`,
      ),
    ).toBe(false);
  });

  it("normalizes relative navigation segments", () => {
    expect(
      isSameOrNestedPath(
        primary,
        `${primary}${path.sep}nested${path.sep}..`,
      ),
    ).toBe(true);
  });
});

describe("resolveSafeDirectory", () => {
  it("resolves an existing regular directory", async () => {
    const result = await resolveSafeDirectory(primary);

    expect(result.exists).toBe(true);
    expect(result.canonicalPath).toBe(
      await fs.realpath(primary),
    );
  });

  it("rejects a missing required directory", async () => {
    await expect(
      resolveSafeDirectory(
        path.join(root, "missing"),
      ),
    ).rejects.toThrow(/does not exist/i);
  });

  it("allows a missing directory when requested", async () => {
    const missing = path.join(root, "future");

    const result = await resolveSafeDirectory(
      missing,
      { allowMissing: true },
    );

    expect(result.exists).toBe(false);
    expect(result.canonicalPath).toBe(missing);
  });

  it("resolves multiple missing ancestor directories", async () => {
    const missing = path.join(
      primary,
      "future",
      "nested",
      "export",
    );

    const result = await resolveSafeDirectory(
      missing,
      { allowMissing: true },
    );

    expect(result.exists).toBe(false);
    expect(result.canonicalPath).toBe(missing);
  });

  it("rejects an empty directory path", async () => {
    await expect(
      resolveSafeDirectory(""),
    ).rejects.toThrow(/non-empty/i);
  });

  it("rejects a non-string directory path", async () => {
    await expect(
      resolveSafeDirectory(null),
    ).rejects.toThrow(/non-empty/i);
  });

  it("rejects a regular file", async () => {
    const file = path.join(root, "file.txt");

    await fs.writeFile(file, "test");

    await expect(
      resolveSafeDirectory(file),
    ).rejects.toThrow(/regular directory/i);
  });

  it("rejects a regular file used as an ancestor", async () => {
    const file = path.join(root, "file.txt");

    await fs.writeFile(file, "test");

    await expect(
      resolveSafeDirectory(
        path.join(file, "nested"),
        { allowMissing: true },
      ),
    ).rejects.toThrow(/regular directory/i);
  });

  it("rejects a directory link or junction", async () => {
    const link = path.join(root, "redirect");

    await createDirectoryLink(primary, link);

    await expect(
      resolveSafeDirectory(link),
    ).rejects.toThrow(/symbolic links|junctions/i);
  });

  it("rejects a redirected existing ancestor", async () => {
    await fs.mkdir(path.join(primary, "nested"));

    const link = path.join(root, "redirect");

    await createDirectoryLink(primary, link);

    await expect(
      resolveSafeDirectory(
        path.join(link, "nested"),
      ),
    ).rejects.toThrow(/symbolic links|junctions/i);
  });

  it("rejects a missing destination under a redirected ancestor", async () => {
    const link = path.join(root, "redirect");

    await createDirectoryLink(primary, link);

    await expect(
      resolveSafeDirectory(
        path.join(link, "future", "export"),
        { allowMissing: true },
      ),
    ).rejects.toThrow(/symbolic links|junctions/i);
  });

  it("does not create missing directories during inspection", async () => {
    const missing = path.join(root, "future");

    await resolveSafeDirectory(
      missing,
      { allowMissing: true },
    );

    await expect(
      fs.lstat(missing),
    ).rejects.toMatchObject({
      code: "ENOENT",
    });
  });
});

describe("assertSeparateDirectories", () => {
  it("allows separate existing directories", async () => {
    const result = await assertSeparateDirectories(
      primary,
      backups,
    );

    expect(result.first.exists).toBe(true);
    expect(result.second.exists).toBe(true);
  });

  it("rejects identical directories", async () => {
    await expect(
      assertSeparateDirectories(primary, primary),
    ).rejects.toThrow(/overlap/i);
  });

  it("rejects a nested destination", async () => {
    const nested = path.join(primary, "nested");

    await fs.mkdir(nested);

    await expect(
      assertSeparateDirectories(primary, nested),
    ).rejects.toThrow(/overlap/i);
  });

  it("rejects a destination containing the source", async () => {
    await expect(
      assertSeparateDirectories(primary, root),
    ).rejects.toThrow(/overlap/i);
  });

  it("allows a separate missing destination", async () => {
    const result = await assertSeparateDirectories(
      primary,
      path.join(root, "future"),
      { allowMissingSecond: true },
    );

    expect(result.second.exists).toBe(false);
  });

  it("rejects a missing nested destination", async () => {
    await expect(
      assertSeparateDirectories(
        primary,
        path.join(primary, "future"),
        { allowMissingSecond: true },
      ),
    ).rejects.toThrow(/overlap/i);
  });

  it("rejects an alias pointing to the source", async () => {
    const alias = path.join(root, "alias");

    await createDirectoryLink(primary, alias);

    await expect(
      assertSeparateDirectories(primary, alias),
    ).rejects.toThrow(/symbolic links|junctions/i);
  });

  it("rejects paths normalized to the same directory", async () => {
    const alias =
      `${primary}${path.sep}nested${path.sep}..`;

    await expect(
      assertSeparateDirectories(primary, alias),
    ).rejects.toThrow(/overlap/i);
  });
});

describe("assertDistinctDirectories", () => {
  it("allows three independent directories", async () => {
    const result = await assertDistinctDirectories([
      { name: "primary", directory: primary },
      { name: "backups", directory: backups },
      { name: "staging", directory: staging },
    ]);

    expect(result).toHaveLength(3);
  });

  it("allows independent future directories", async () => {
    const result = await assertDistinctDirectories([
      { name: "primary", directory: primary },
      {
        name: "backups",
        directory: path.join(root, "future-backups"),
        allowMissing: true,
      },
      {
        name: "staging",
        directory: path.join(root, "future-staging"),
        allowMissing: true,
      },
    ]);

    expect(result.map((entry) => entry.exists)).toEqual([
      true,
      false,
      false,
    ]);
  });

  it("detects overlap between non-primary directories", async () => {
    await expect(
      assertDistinctDirectories([
        { name: "primary", directory: primary },
        { name: "backups", directory: backups },
        { name: "staging", directory: backups },
      ]),
    ).rejects.toThrow(/backups and staging/i);
  });

  it("detects nested future directories", async () => {
    const future = path.join(root, "future");

    await expect(
      assertDistinctDirectories([
        {
          name: "backups",
          directory: future,
          allowMissing: true,
        },
        {
          name: "staging",
          directory: path.join(future, "staging"),
          allowMissing: true,
        },
      ]),
    ).rejects.toThrow(/overlap/i);
  });

  it("rejects duplicate directory names", async () => {
    await expect(
      assertDistinctDirectories([
        { name: "data", directory: primary },
        { name: "data", directory: backups },
      ]),
    ).rejects.toThrow(/duplicate directory name/i);
  });

  it("rejects unnamed directory definitions", async () => {
    await expect(
      assertDistinctDirectories([
        { directory: primary },
      ]),
    ).rejects.toThrow(/must have a name/i);
  });

  it("rejects invalid directory collections", async () => {
    await expect(
      assertDistinctDirectories(null),
    ).rejects.toThrow(/must be an array/i);
  });

  it("rejects redirected staging directories", async () => {
    const alias = path.join(root, "staging-alias");

    await createDirectoryLink(backups, alias);

    await expect(
      assertDistinctDirectories([
        { name: "primary", directory: primary },
        { name: "backups", directory: backups },
        { name: "staging", directory: alias },
      ]),
    ).rejects.toThrow(/symbolic links|junctions/i);
  });
});