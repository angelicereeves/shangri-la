import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { doc, setDoc, type Firestore } from "firebase/firestore";
import { COLLECTIONS } from "@/config/database";
import {
  createGrowthClientEmulatorHarness,
  GROWTH_CLIENT_EMULATOR_ENABLED,
} from "../testing/clientEmulatorHarness";
import { executeGrowthCareerMutation } from "../server/career/executeMutation";
import {
  readGrowthCareer, readGrowthCareerDirection, readGrowthCareerRole,
  readGrowthCareerHistoryDetail, readGrowthCareerHistoryRevisions,
} from "./careerReadService";

const binding = vi.hoisted(() => ({ db: undefined as Firestore | undefined }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/firebase/client", () => ({ get db() { return binding.db; } }));

describe.runIf(GROWTH_CLIENT_EMULATOR_ENABLED)("Career owner access", () => {
  it("reads transaction output and protects records and revisions", async () => {
    const harness = await createGrowthClientEmulatorHarness();
    try {
      const userId = harness.createUser();
      binding.db = harness.authenticatedDatabase(userId);
      let clock = Date.parse("2026-12-17T10:00:00Z");
      const mutate = (operationType: string, payload: unknown) =>
        executeGrowthCareerMutation({
          userId, request: { operationId: randomUUID(), operationType, payload },
        }, {
          database: harness.database,
          createTimestamp: () => new Date(clock++).toISOString(),
        });
      const direction = await mutate("career.createDirection", { title: "Design" });
      const role = await mutate("career.createRole", { title: "Designer" });
      const record = await mutate("career.createHistory", {
        title: "Designer", experienceType: "employment",
      });
      const id = record.entityId;
      await mutate("career.voidHistory", { entityId: id, expectedVersion: 1 });
      expect(await readGrowthCareer(userId)).toMatchObject({
        directions: [{ id: direction.entityId }],
        roles: [{ id: role.entityId }],
        history: [{ id, status: "voided" }],
      });
      expect(await readGrowthCareerDirection(userId, direction.entityId)).toBeTruthy();
      expect(await readGrowthCareerRole(userId, role.entityId)).toBeTruthy();
      const detail = await readGrowthCareerHistoryDetail(userId, id);
      expect(detail?.revisions.map(item => item.action)).toEqual(["voided", "created"]);
      const denied = { code: "permission-denied" };
      for (const name of [
        COLLECTIONS.GROWTH_CAREER_DIRECTIONS, COLLECTIONS.GROWTH_CAREER_ROLES,
        COLLECTIONS.GROWTH_CAREER_HISTORY, COLLECTIONS.GROWTH_RECORD_REVISIONS,
      ]) {
        await expect(setDoc(doc(binding.db, "users", userId, name, "new"), {}))
          .rejects.toMatchObject(denied);
      }
      binding.db = harness.authenticatedDatabase(harness.createUser());
      await expect(readGrowthCareerDirection(userId, direction.entityId)).rejects.toMatchObject(denied);
      await expect(readGrowthCareerRole(userId, role.entityId)).rejects.toMatchObject(denied);
      await expect(readGrowthCareerHistoryDetail(userId, id)).rejects.toMatchObject(denied);
      await expect(readGrowthCareerHistoryRevisions(userId, id)).rejects.toMatchObject(denied);
      binding.db = harness.unauthenticatedDatabase();
      await expect(readGrowthCareer(userId)).rejects.toMatchObject(denied);
    } finally {
      binding.db = undefined;
      await harness.cleanup();
      await harness.close();
    }
  }, 30000);
});
