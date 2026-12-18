import { expect, it } from "vitest";
import { GROWTH_SCHEMA_VERSION } from "@/config/growth";
import {
  buildGrowthCareerSnapshot,
  buildGrowthCareerHistoryRevisionSnapshot,
} from "./careerSnapshot";

const owner = "owner-1";
const time = "2026-12-17T10:00:00.000Z";
const base = {
  userId: owner, schemaVersion: GROWTH_SCHEMA_VERSION, version: 1,
  createdAt: time, updatedAt: time, title: "Designer", tagIds: [],
};
const role = {
  ...base, normalizedTitle: "designer", favorite: false,
  directionIds: [], skillRequirements: [],
};
const snapshot = {
  title: base.title, tagIds: [], directionIds: [], roleIds: [], skillIds: [],
  status: "recorded", experienceType: "employment", isCurrent: false,
};
const history = { ...base, ...snapshot, currentRevisionId: "rev-1", revisionNumber: 1 };
function document(id: string, fields: object) {
  return { id, data: { id, ...fields } };
}

it("orders planning ties and current experiences with independent lifecycle filters", () => {
  const documents = {
    directions: [],
    roles: [document("role-b", role), document("role-a", role),
      document("role-c", { ...role, favorite: true }),
      document("role-d", { ...role, archivedAt: time })],
    history: [document("job-a", history), document("job-b", { ...history, isCurrent: true }),
      document("job-c", { ...history, status: "voided" })],
  };
  const result = buildGrowthCareerSnapshot(owner, documents, "active", "recorded");
  expect(result.roles.map(item => item.id)).toEqual(["role-c", "role-a", "role-b"]);
  expect(result.history.map(item => item.id)).toEqual(["job-b", "job-a"]);
});

it("validates hidden documents and rejects duplicate or mismatched identities", () => {
  const item = document("role-a", role);
  for (const roles of [
    [item, item], [{ ...item, id: "role-b" }],
    [document("role-a", { ...role, archivedAt: time, userId: "other" })],
  ]) {
    expect(() => buildGrowthCareerSnapshot(owner, { roles, directions: [], history: [] }, "active"))
      .toThrow(expect.objectContaining({ code: "INTEGRITY_ERROR" }));
  }
});

it("checks revision ownership, parent, predecessor and lifecycle content", () => {
  const initial = {
    userId: owner, schemaVersion: GROWTH_SCHEMA_VERSION, entityType: "career-history",
    entityId: "job-a", recordedAt: time, operationId: "operation-1",
    action: "created", revisionNumber: 1, snapshot,
  };
  const next = {
    ...initial, action: "voided", operationId: "operation-2", revisionNumber: 2,
    previousRevisionId: "rev-1", snapshot: { ...snapshot, status: "voided" },
  };
  const build = (fields: object) => buildGrowthCareerHistoryRevisionSnapshot(owner, "job-a", [
    document("rev-2", { ...next, ...fields }), document("rev-1", initial),
  ]);
  expect(build({}).map(item => item.id)).toEqual(["rev-2", "rev-1"]);
  for (const fields of [
    { userId: "other" }, { entityId: "job-b" }, { previousRevisionId: "rev-3" },
    { snapshot: { ...next.snapshot, title: "Changed" } },
  ]) {
    expect(() => build(fields)).toThrow(expect.objectContaining({ code: "INTEGRITY_ERROR" }));
  }
});
