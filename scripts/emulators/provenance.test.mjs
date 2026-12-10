import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";

import { PROJECT_ID } from "./config.mjs";
import {
  assertImportableEmulatorExport,
  inspectEmulatorExport,
  recordFreshExportProject,
} from "./persistence.mjs";
import { prepareEmulatorSnapshot } from "./prepareSnapshot.mjs";
import { createExportFixture } from "./testing/pathFixtures.mjs";

let workspace;
let source;
const filename = "shangri-la-export-provenance.json";

beforeEach(async () => {
  workspace = await fs.mkdtemp(path.join(os.tmpdir(), "shangri-la-provenance-"));
  source = path.join(workspace, "export");
  await createExportFixture(source);
});
afterEach(async () => {
  if (workspace) await fs.rm(workspace, { recursive: true, force: true });
});

it("requires explicit consent for a legacy export without changing it", async () => {
  const snapshot = await inspectEmulatorExport(source);
  expect(snapshot.projectId).toBeNull();
  expect(() => assertImportableEmulatorExport(snapshot)).toThrow("--allow-unlabeled");
  expect(assertImportableEmulatorExport(snapshot, { allowUnlabeled: true })).toBe(snapshot);
  await expect(fs.stat(path.join(source, filename))).rejects.toMatchObject({ code: "ENOENT" });
});

it("labels a new valid export once", async () => {
  await recordFreshExportProject(source);
  const snapshot = await inspectEmulatorExport(source);
  expect(assertImportableEmulatorExport(snapshot).projectId).toBe(PROJECT_ID);
  await expect(recordFreshExportProject(source)).rejects.toMatchObject({ code: "EEXIST" });
});

it("refuses a mismatch regardless of the legacy override", async () => {
  await fs.writeFile(path.join(source, filename), JSON.stringify({ version: 1, projectId: "demo-other-worktree" }));
  const snapshot = await inspectEmulatorExport(source);
  expect(snapshot.valid).toBe(true);
  expect(() => assertImportableEmulatorExport(snapshot, { allowUnlabeled: true })).toThrow("demo-other-worktree");
});

it("fails closed for unsupported provenance versions", async () => {
  await fs.writeFile(path.join(source, filename), JSON.stringify({ version: 2, projectId: PROJECT_ID }));
  const snapshot = await inspectEmulatorExport(source);
  expect(snapshot.valid).toBe(false);
  expect(() => assertImportableEmulatorExport(snapshot, { allowUnlabeled: true })).toThrow("Invalid emulator export provenance");
});

it("preserves the label when staging a verified copy", async () => {
  await recordFreshExportProject(source);
  const prepared = await prepareEmulatorSnapshot({
    sourceDirectory: source,
    dataDirectory: path.join(workspace, "primary"),
    stagingDirectory: path.join(workspace, "staging"),
  });
  const copied = await inspectEmulatorExport(prepared.preparedDirectory);
  expect(assertImportableEmulatorExport(copied).projectId).toBe(PROJECT_ID);
});

it("refuses to stage an explicitly foreign snapshot", async () => {
  await fs.writeFile(path.join(source, filename), JSON.stringify({ version: 1, projectId: "demo-other-worktree" }));
  await expect(prepareEmulatorSnapshot({
    sourceDirectory: source,
    dataDirectory: path.join(workspace, "primary"),
    stagingDirectory: path.join(workspace, "staging"),
  })).rejects.toThrow("demo-other-worktree");
});
