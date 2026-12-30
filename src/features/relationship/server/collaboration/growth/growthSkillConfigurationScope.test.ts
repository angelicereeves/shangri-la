import {
  afterAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import {
  initializeApp,
  deleteApp,
} from "firebase-admin/app";

import {
  getFirestore,
  type Transaction,
} from "firebase-admin/firestore";

vi.mock("server-only", () => ({}));

import { COLLECTIONS } from "@/config/database";

import {
  growthAdminDocument,
} from "@/lib/firebase/growthAdminReferences";

import {
  createGrowthSkillConfigurationScope,
} from "./growthSkillConfigurationScope";

const app = initializeApp(
  {
    projectId: "demo-growth-skill-configuration-scope",
  },
  "growth-skill-configuration-scope-tests",
);

const database = getFirestore(app);

const OWNER = "owner-a";
const COLLABORATOR = "collaborator-a";
const SKILL = "skill-a";
const OTHER_SKILL = "skill-b";

afterAll(async () => {
  await deleteApp(app);
});

function targetReference() {
  return growthAdminDocument(
    database,
    OWNER,
    COLLECTIONS.GROWTH_SKILLS,
    SKILL,
  );
}

function fixture() {
  const native = {
    get: vi.fn().mockResolvedValue({
      exists: true,
    }),
    set: vi.fn(),
    create: vi.fn(),
    delete: vi.fn(),
    update: vi.fn(),
  };

  const transaction =
    native as unknown as Transaction;

  const scope =
    createGrowthSkillConfigurationScope({
      database,
      transaction,
      ownerUserId: OWNER,
      skillId: SKILL,
    });

  return {
    native,
    transaction,
    scope,
  };
}

function expectNoWrites(
  f: ReturnType<typeof fixture>,
) {
  expect(f.native.set).not.toHaveBeenCalled();
  expect(f.native.create).not.toHaveBeenCalled();
  expect(f.native.delete).not.toHaveBeenCalled();
  expect(f.native.update).not.toHaveBeenCalled();
}

function unauthorizedReferences() {
  return [
    growthAdminDocument(
      database,
      OWNER,
      COLLECTIONS.GROWTH_SKILLS,
      OTHER_SKILL,
    ),

    growthAdminDocument(
      database,
      COLLABORATOR,
      COLLECTIONS.GROWTH_SKILLS,
      SKILL,
    ),

    growthAdminDocument(
      database,
      OWNER,
      COLLECTIONS.GROWTH_TAGS,
      "tag-a",
    ),

    growthAdminDocument(
      database,
      OWNER,
      COLLECTIONS.GROWTH_DOMAINS,
      "domain-a",
    ),

    growthAdminDocument(
      database,
      OWNER,
      COLLECTIONS.GROWTH_CATEGORIES,
      "category-a",
    ),

    growthAdminDocument(
      database,
      OWNER,
      COLLECTIONS.GROWTH_SKILL_ASSESSMENTS,
      "assessment-a",
    ),

    growthAdminDocument(
      database,
      OWNER,
      COLLECTIONS.GROWTH_LEARNING_ITEMS,
      "learning-a",
    ),

    growthAdminDocument(
      database,
      OWNER,
      COLLECTIONS.GROWTH_PATHS,
      "path-a",
    ),

    growthAdminDocument(
      database,
      OWNER,
      COLLECTIONS.GROWTH_INTERESTS,
      "interest-a",
    ),
  ];
}

describe("collaborative Growth Skill configuration scope", () => {
  describe("authorized reads", () => {
    it("allows reading the authorized owner Skill", async () => {
      const f = fixture();

      const reference = targetReference();

      await f.scope.transaction.get(reference);

      expect(f.native.get)
        .toHaveBeenCalledExactlyOnceWith(reference);

      expectNoWrites(f);
    });

    it("allows repeated reads of the authorized Skill", async () => {
      const f = fixture();

      await f.scope.transaction.get(targetReference());
      await f.scope.transaction.get(targetReference());

      expect(f.native.get).toHaveBeenCalledTimes(2);

      expectNoWrites(f);
    });
  });

  describe("unauthorized reads", () => {
    it.each(
      unauthorizedReferences().map(
        (reference) => [reference.path, reference] as const,
      ),
    )("rejects reading %s", async (_path, reference) => {
      const f = fixture();

      await expect(
        async () => f.scope.transaction.get(reference),
      ).rejects.toThrow();

      expect(f.native.get).not.toHaveBeenCalled();

      expectNoWrites(f);
    });

    it("rejects collection retrieval", async () => {
      const f = fixture();

      await expect(
        async () =>
          f.scope.transaction.get(
            targetReference().parent,
          ),
      ).rejects.toThrow();

      expect(f.native.get).not.toHaveBeenCalled();

      expectNoWrites(f);
    });

    it("rejects filtered collection queries", async () => {
      const f = fixture();

      const query = targetReference()
        .parent
        .where("title", "==", "TypeScript");

      await expect(
        async () => f.scope.transaction.get(query),
      ).rejects.toThrow();

      expect(f.native.get).not.toHaveBeenCalled();

      expectNoWrites(f);
    });
  });

  describe("authorized staged writes", () => {
    it("stages replacement of the authorized Skill", () => {
      const f = fixture();

      const document = {
        title: "Updated Skill",
        version: 2,
      };

      f.scope.transaction.set(
        targetReference(),
        document,
      );

      expectNoWrites(f);

      const prepared = f.scope.prepare();

      expect(prepared.writeCount).toBe(1);

      expect(prepared.inspect()[0]).toMatchObject({
        kind: "set",
        data: document,
      });

      prepared.apply(f.transaction);

      expect(f.native.set)
        .toHaveBeenCalledExactlyOnceWith(
          targetReference(),
          document,
        );

      expect(f.native.create).not.toHaveBeenCalled();
      expect(f.native.delete).not.toHaveBeenCalled();
    });

    it("supports an unchanged mutation with no writes", () => {
      const f = fixture();

      const prepared = f.scope.prepare();

      expect(prepared.writeCount).toBe(0);
      expect(prepared.inspect()).toEqual([]);

      prepared.apply(f.transaction);

      expectNoWrites(f);
    });
  });

  describe("unauthorized writes", () => {
    it.each(
      unauthorizedReferences().map(
        (reference) => [reference.path, reference] as const,
      ),
    )("rejects replacing %s", (_path, reference) => {
      const f = fixture();

      expect(() =>
        f.scope.transaction.set(
          reference,
          { title: "Unauthorized update" },
        ),
      ).toThrow();

      expectNoWrites(f);
    });

    it("rejects creation of the authorized Skill", () => {
      const f = fixture();

      expect(() =>
        f.scope.transaction.create(
          targetReference(),
          { title: "Unauthorized creation" },
        ),
      ).toThrow();

      expectNoWrites(f);
    });

    it("rejects creation of another Skill", () => {
      const f = fixture();

      expect(() =>
        f.scope.transaction.create(
          growthAdminDocument(
            database,
            OWNER,
            COLLECTIONS.GROWTH_SKILLS,
            OTHER_SKILL,
          ),
          { title: "Unauthorized creation" },
        ),
      ).toThrow();

      expectNoWrites(f);
    });

    it("rejects deletion of the authorized Skill", () => {
      const f = fixture();

      expect(() =>
        f.scope.transaction.delete(
          targetReference(),
        ),
      ).toThrow();

      expectNoWrites(f);
    });

    it("rejects partial updates", () => {
      const f = fixture();

      expect(() =>
        // @ts-expect-error -- Partial updates are intentionally unsupported.
        f.scope.transaction.update(
          targetReference(),
          { title: "Partial update" },
        ),
      ).toThrow();

      expectNoWrites(f);
    });

    it("rejects merged replacements", () => {
      const f = fixture();

      expect(() =>
        f.scope.transaction.set(
          targetReference(),
          { title: "Merged update" },
          // @ts-expect-error -- Merge options are intentionally unsupported.
          { merge: true },
        ),
      ).toThrow();

      expectNoWrites(f);
    });
  });

  describe("transaction isolation", () => {
    it("rejects applying writes to another transaction", () => {
      const f = fixture();
      const other = fixture();

      f.scope.transaction.set(
        targetReference(),
        { title: "Updated Skill" },
      );

      const prepared = f.scope.prepare();

      expect(() =>
        prepared.apply(other.transaction),
      ).toThrow();

      expectNoWrites(f);
      expectNoWrites(other);
    });

    it("rejects applying the same writes twice", () => {
      const f = fixture();

      f.scope.transaction.set(
        targetReference(),
        { title: "Updated Skill" },
      );

      const prepared = f.scope.prepare();

      prepared.apply(f.transaction);

      expect(() =>
        prepared.apply(f.transaction),
      ).toThrow();

      expect(f.native.set).toHaveBeenCalledTimes(1);
    });

    it("rejects duplicate staged replacements", () => {
      const f = fixture();

      f.scope.transaction.set(
        targetReference(),
        { title: "First update" },
      );

      expect(() =>
        f.scope.transaction.set(
          targetReference(),
          { title: "Second update" },
        ),
      ).toThrow();

      expectNoWrites(f);
    });

    it("invalidates earlier staged writes after an unauthorized write", () => {
      const f = fixture();

      f.scope.transaction.set(
        targetReference(),
        { title: "Authorized update" },
      );

      expect(() =>
        f.scope.transaction.set(
          growthAdminDocument(
            database,
            OWNER,
            COLLECTIONS.GROWTH_SKILLS,
            OTHER_SKILL,
          ),
          { title: "Unauthorized update" },
        ),
      ).toThrow();

      expect(() => f.scope.prepare()).toThrow();

      expectNoWrites(f);
    });
  });
});
