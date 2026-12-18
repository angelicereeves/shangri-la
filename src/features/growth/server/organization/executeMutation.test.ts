import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import type {
  Firestore,
} from "firebase-admin/firestore";

import type {
  GrowthOrganizationOperation,
} from "@/types/growth/organizationOperations";

import {
  parseGrowthOrganizationRequest,
} from "@/lib/validation/growth/organizationDispatch";

import type {
  GrowthOrganizationMutationHandlerRegistry,
  GrowthOrganizationTransactionDependencies,
} from "./transactionContracts";

vi.mock("server-only", () => ({}));

vi.mock("./transactionRunner", () => ({
  runGrowthOrganizationTransaction: vi.fn(),
}));

import {
  runGrowthOrganizationTransaction,
} from "./transactionRunner";

import {
  GROWTH_ORGANIZATION_HANDLER_REGISTRY,
} from "./handlerRegistry";

import {
  executeGrowthOrganizationMutation,
} from "./executeMutation";

import { handleGrowthCreateDomain } from "./handlers/createDomain";
import { handleGrowthCreateCategory } from "./handlers/createCategory";
import { handleGrowthCreateSubcategory } from "./handlers/createSubcategory";
import { handleGrowthCreateTag } from "./handlers/createTag";

import { handleGrowthUpdateDomain } from "./handlers/updateDomain";
import { handleGrowthUpdateCategory } from "./handlers/updateCategory";
import { handleGrowthUpdateSubcategory } from "./handlers/updateSubcategory";
import { handleGrowthUpdateTag } from "./handlers/updateTag";

import { handleGrowthMoveCategory } from "./handlers/moveCategory";
import { handleGrowthMoveSubcategory } from "./handlers/moveSubcategory";

import { handleGrowthArchiveDomain } from "./handlers/archiveDomain";
import { handleGrowthArchiveCategory } from "./handlers/archiveCategory";
import { handleGrowthArchiveSubcategory } from "./handlers/archiveSubcategory";
import { handleGrowthArchiveTag } from "./handlers/archiveTag";

import { handleGrowthRestoreDomain } from "./handlers/restoreDomain";
import { handleGrowthRestoreCategory } from "./handlers/restoreCategory";
import { handleGrowthRestoreSubcategory } from "./handlers/restoreSubcategory";
import { handleGrowthRestoreTag } from "./handlers/restoreTag";

import { handleGrowthReorderDomain } from "./handlers/reorderDomain";
import { handleGrowthReorderCategory } from "./handlers/reorderCategory";
import { handleGrowthReorderSubcategory } from "./handlers/reorderSubcategory";

const USER_ID = "authenticated-user-001";
const OPERATION_ID = "operation-001";
const ENTITY_ID = "entity-001";
const TIMESTAMP = "2026-12-16T12:00:00.000Z";

const EXPECTED_HANDLERS = {
  "organization.createDomain": handleGrowthCreateDomain,
  "organization.createCategory": handleGrowthCreateCategory,
  "organization.createSubcategory": handleGrowthCreateSubcategory,
  "organization.createTag": handleGrowthCreateTag,

  "organization.updateDomain": handleGrowthUpdateDomain,
  "organization.updateCategory": handleGrowthUpdateCategory,
  "organization.updateSubcategory": handleGrowthUpdateSubcategory,
  "organization.updateTag": handleGrowthUpdateTag,

  "organization.moveCategory": handleGrowthMoveCategory,
  "organization.moveSubcategory": handleGrowthMoveSubcategory,

  "organization.archiveDomain": handleGrowthArchiveDomain,
  "organization.archiveCategory": handleGrowthArchiveCategory,
  "organization.archiveSubcategory": handleGrowthArchiveSubcategory,
  "organization.archiveTag": handleGrowthArchiveTag,

  "organization.restoreDomain": handleGrowthRestoreDomain,
  "organization.restoreCategory": handleGrowthRestoreCategory,
  "organization.restoreSubcategory": handleGrowthRestoreSubcategory,
  "organization.restoreTag": handleGrowthRestoreTag,

  "organization.reorderDomain": handleGrowthReorderDomain,
  "organization.reorderCategory": handleGrowthReorderCategory,
  "organization.reorderSubcategory": handleGrowthReorderSubcategory,
} satisfies GrowthOrganizationMutationHandlerRegistry;

const VERSIONED = {
  entityId: ENTITY_ID,
  expectedVersion: 1,
};

const UPDATE = {
  ...VERSIONED,
  changes: {
    name: "Updated name",
  },
};

const REORDER = {
  ...VERSIONED,
  order: 50,
};

const PAYLOADS = {
  "organization.createDomain": {
    name: "Professional development",
    order: 0,
  },

  "organization.createCategory": {
    name: "Software development",
    domainId: "domain-001",
    order: 0,
  },

  "organization.createSubcategory": {
    name: "Frontend development",
    categoryId: "category-001",
    order: 0,
  },

  "organization.createTag": {
    name: "Practice",
  },

  "organization.updateDomain": UPDATE,
  "organization.updateCategory": UPDATE,
  "organization.updateSubcategory": UPDATE,
  "organization.updateTag": UPDATE,

  "organization.moveCategory": {
    ...VERSIONED,
    domainId: "domain-002",
  },

  "organization.moveSubcategory": {
    ...VERSIONED,
    categoryId: "category-002",
  },

  "organization.archiveDomain": VERSIONED,
  "organization.archiveCategory": VERSIONED,
  "organization.archiveSubcategory": VERSIONED,
  "organization.archiveTag": VERSIONED,

  "organization.restoreDomain": VERSIONED,
  "organization.restoreCategory": VERSIONED,
  "organization.restoreSubcategory": VERSIONED,
  "organization.restoreTag": VERSIONED,

  "organization.reorderDomain": REORDER,
  "organization.reorderCategory": REORDER,
  "organization.reorderSubcategory": REORDER,
} satisfies Record<
  GrowthOrganizationOperation,
  unknown
>;

const OPERATIONS = Object.keys(
  EXPECTED_HANDLERS,
) as GrowthOrganizationOperation[];

const runner = vi.mocked(
  runGrowthOrganizationTransaction,
);

function createDependencies():
  GrowthOrganizationTransactionDependencies {
  return {
    database: {} as Firestore,

    createTimestamp: vi.fn(
      () => TIMESTAMP,
    ),

    generateEntityId: vi.fn(
      () => "generated-entity-001",
    ),
  };
}

function createRequest(
  operationType: GrowthOrganizationOperation =
    "organization.createDomain",
) {
  return {
    operationId: OPERATION_ID,
    operationType,
    payload: structuredClone(
      PAYLOADS[operationType],
    ),
  };
}

beforeEach(() => {
  runner.mockReset();
});

describe("Production Growth organization handler registry", () => {
  it("contains exactly the supported handler mappings", () => {
    expect(
      GROWTH_ORGANIZATION_HANDLER_REGISTRY,
    ).toStrictEqual(EXPECTED_HANDLERS);

    expect(
      Object.keys(
        GROWTH_ORGANIZATION_HANDLER_REGISTRY,
      ),
    ).toHaveLength(21);
  });

  it("prevents runtime modification of the registry", () => {
    expect(
      Object.isFrozen(
        GROWTH_ORGANIZATION_HANDLER_REGISTRY,
      ),
    ).toBe(true);
  });

  it.each(OPERATIONS)(
    "registers the correct handler for %s",
    (operationType) => {
      expect(
        GROWTH_ORGANIZATION_HANDLER_REGISTRY[
          operationType
        ],
      ).toBe(
        EXPECTED_HANDLERS[operationType],
      );
    },
  );
});

describe("Production Growth organization dispatcher", () => {
  it.each(OPERATIONS)(
    "dispatches %s through the existing transaction runner",
    async (operationType) => {
      const dependencies = createDependencies();

      const request = createRequest(
        operationType,
      );

      const validated =
        parseGrowthOrganizationRequest(
          request,
        );

      const result = {
        entityId: ENTITY_ID,
        version: 1 as const,
        changed: true as const,
      };

      runner.mockResolvedValue(result);

      await expect(
        executeGrowthOrganizationMutation(
          {
            userId: USER_ID,
            request,
          },
          dependencies,
        ),
      ).resolves.toBe(result);

      expect(runner)
        .toHaveBeenCalledTimes(1);

      expect(runner)
        .toHaveBeenCalledWith(
          operationType,
          {
            userId: USER_ID,
            request: validated,
            handler:
              EXPECTED_HANDLERS[operationType],
          },
          dependencies,
        );

      const forwarded =
        runner.mock.calls[0];

      expect(forwarded[1].request)
        .not.toBe(request);

      expect(forwarded[2])
        .toBe(dependencies);

      expect(dependencies.createTimestamp)
        .not.toHaveBeenCalled();

      expect(dependencies.generateEntityId)
        .not.toHaveBeenCalled();
    },
  );

  const invalidCases = [
    {
      label: "null request",
      request: null,
    },
    {
      label: "missing operation type",
      request: {
        operationId: OPERATION_ID,
        payload: {},
      },
    },
    {
      label: "unsupported operation",
      request: {
        ...createRequest(),
        operationType: "organization.deleteDomain",
      },
    },
    {
      label: "inherited registry property",
      request: {
        ...createRequest(),
        operationType: "constructor",
      },
    },
    {
      label: "missing required payload fields",
      request: {
        ...createRequest(),
        payload: {},
      },
    },
    {
      label: "client-supplied user identity",
      request: {
        ...createRequest(),
        userId: "another-user",
      },
    },
    {
      label: "client-supplied entity ownership",
      request: {
        ...createRequest(),
        payload: {
          name: "Example",
          order: 0,
          userId: "another-user",
        },
      },
    },
    {
      label: "client-supplied lifecycle timestamp",
      request: {
        ...createRequest(
          "organization.archiveDomain",
        ),
        payload: {
          ...VERSIONED,
          archivedAt: TIMESTAMP,
        },
      },
    },
  ];

  it.each(invalidCases)(
    "rejects $label before transaction execution",
    async ({ request }) => {
      const dependencies = createDependencies();

      await expect(
        executeGrowthOrganizationMutation(
          {
            userId: USER_ID,
            request,
          },
          dependencies,
        ),
      ).rejects.toThrow();

      expect(runner)
        .not.toHaveBeenCalled();

      expect(dependencies.createTimestamp)
        .not.toHaveBeenCalled();

      expect(dependencies.generateEntityId)
        .not.toHaveBeenCalled();
    },
  );

  it("propagates transaction failures without replacing them", async () => {
    const failure = new Error(
      "Transaction execution failed",
    );

    runner.mockRejectedValue(failure);

    await expect(
      executeGrowthOrganizationMutation(
        {
          userId: USER_ID,
          request: createRequest(),
        },
        createDependencies(),
      ),
    ).rejects.toBe(failure);

    expect(runner)
      .toHaveBeenCalledTimes(1);
  });
});
