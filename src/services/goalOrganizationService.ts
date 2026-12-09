import {
  getDocFromServer,
  getDocsFromServer,
  runTransaction,
  type Transaction,
  type DocumentReference,
} from "firebase/firestore";

import { db } from "@/lib/firebase/client";

import {
  goalOrganizationCollection,
  goalOrganizationDocument,
  newGoalOrganizationDocument,
  type GoalOrganizationCollectionName,
} from "@/lib/firebase/goalReferences";

import {
  serializeGoalDocument,
  deserializeGoalDocument,
} from "@/lib/firebase/goalSerialization";

import {
  createGoalCategoryInputSchema,
  updateGoalCategoryInputSchema,
  goalCategoryDocumentSchema,

  createGoalVisionInputSchema,
  updateGoalVisionInputSchema,
  goalVisionDocumentSchema,

  createGoalValueInputSchema,
  updateGoalValueInputSchema,
  goalValueDocumentSchema,

  createGoalAspirationInputSchema,
  updateGoalAspirationInputSchema,
  goalAspirationDocumentSchema,
} from "@/lib/validation/goalOrganization";

import {
  goalOrderSchema,
  goalVersionSchema,
} from "@/lib/validation/goalPrimitives";

import {
  GoalConflictError,
  GoalOperationError,
  assertDocumentsAbsent,
} from "@/services/goalService";

import {
  throwIfRequestCancelled,
  type RequestCancellationOptions,
} from "@/lib/utils/requestCancellation";

/* =========================================================
   Organization contracts
   ========================================================= */

export type GoalOrganizationKind =
  GoalOrganizationCollectionName;

export interface GoalOrganizationEntityMap {
  goalCategories: ReturnType<
    typeof goalCategoryDocumentSchema.parse
  >;

  goalVisions: ReturnType<
    typeof goalVisionDocumentSchema.parse
  >;

  goalValues: ReturnType<
    typeof goalValueDocumentSchema.parse
  >;

  goalAspirations: ReturnType<
    typeof goalAspirationDocumentSchema.parse
  >;
}

export type GoalOrganizationEntity<
  K extends GoalOrganizationKind = GoalOrganizationKind,
> = GoalOrganizationEntityMap[K];

interface Parser<T> {
  parse(input: unknown): T;
}

interface OrganizationDefinition<
  K extends GoalOrganizationKind,
> {
  document: Parser<GoalOrganizationEntity<K>>;
  create: Parser<object>;
  update: Parser<object>;
}

const definitions: {
  [K in GoalOrganizationKind]: OrganizationDefinition<K>;
} = {
  goalCategories: {
    document: goalCategoryDocumentSchema,
    create: createGoalCategoryInputSchema,
    update: updateGoalCategoryInputSchema,
  },

  goalVisions: {
    document: goalVisionDocumentSchema,
    create: createGoalVisionInputSchema,
    update: updateGoalVisionInputSchema,
  },

  goalValues: {
    document: goalValueDocumentSchema,
    create: createGoalValueInputSchema,
    update: updateGoalValueInputSchema,
  },

  goalAspirations: {
    document: goalAspirationDocumentSchema,
    create: createGoalAspirationInputSchema,
    update: updateGoalAspirationInputSchema,
  },
};

function getDefinition<K extends GoalOrganizationKind>(
  kind: K,
): OrganizationDefinition<K> {
  return definitions[kind];
}

/* =========================================================
   Service errors and parameters
   ========================================================= */

export class GoalOrganizationNotFoundError extends Error {
  constructor() {
    super("This organization item could not be found.");
    this.name = "GoalOrganizationNotFoundError";
  }
}

export interface GoalOrganizationCreationParameters {
  input: unknown;
  order: number;
}

export interface GoalOrganizationUpdateParameters {
  input: unknown;
  expectedVersion: number;
}

export interface GoalOrganizationArchivalParameters {
  archived: boolean;
  expectedVersion: number;
}

export interface GoalOrganizationReorderItem {
  id: string;
  expectedVersion: number;
}

export interface GoalOrganizationListOptions
  extends RequestCancellationOptions {
  includeArchived?: boolean;
}

/* =========================================================
   Shared transaction helpers
   ========================================================= */

async function readTransactionEntity<
  K extends GoalOrganizationKind,
>(
  transaction: Transaction,
  reference: DocumentReference,
  uid: string,
  kind: K,
  expectedVersion: number,
): Promise<GoalOrganizationEntity<K>> {
  goalVersionSchema.parse(expectedVersion);

  const snapshot = await transaction.get(reference);

  if (!snapshot.exists()) {
    throw new GoalOrganizationNotFoundError();
  }

  const entity = deserializeGoalDocument(
    snapshot,
    getDefinition(kind).document,
    uid,
  );

  if (entity.version !== expectedVersion) {
    throw new GoalConflictError();
  }

  return entity;
}

function getMutationTimestamp(
  entity: GoalOrganizationEntity,
): string {
  const timestamp = new Date().toISOString();

  if (
    Date.parse(timestamp) <
    Date.parse(entity.updatedAt)
  ) {
    throw new GoalOperationError(
      "organization_timestamp_conflict",
    );
  }

  return timestamp;
}

function sortEntities<
  T extends GoalOrganizationEntity,
>(entities: T[]): T[] {
  return entities.sort(
    (left, right) =>
      left.order - right.order ||
      left.id.localeCompare(right.id),
  );
}

/* =========================================================
   Retrieve organization entities
   ========================================================= */

export async function getGoalOrganizationEntity<
  K extends GoalOrganizationKind,
>(
  uid: string,
  kind: K,
  entityId: string,
  options: RequestCancellationOptions = {},
): Promise<GoalOrganizationEntity<K> | null> {
  throwIfRequestCancelled(options.signal);

  const snapshot = await getDocFromServer(
    goalOrganizationDocument(uid, kind, entityId),
  );

  throwIfRequestCancelled(options.signal);

  if (!snapshot.exists()) {
    return null;
  }

  return deserializeGoalDocument(
    snapshot,
    getDefinition(kind).document,
    uid,
  );
}

export async function listGoalOrganizationEntities<
  K extends GoalOrganizationKind,
>(
  uid: string,
  kind: K,
  options: GoalOrganizationListOptions = {},
): Promise<GoalOrganizationEntity<K>[]> {
  throwIfRequestCancelled(options.signal);

  const snapshot = await getDocsFromServer(
    goalOrganizationCollection(uid, kind),
  );

  throwIfRequestCancelled(options.signal);

  const definition = getDefinition(kind);

  const entities = snapshot.docs.map((document) =>
    deserializeGoalDocument(
      document,
      definition.document,
      uid,
    ),
  );

  return sortEntities(
    entities.filter(
      (entity) =>
        options.includeArchived ||
        entity.archivedAt === undefined,
    ),
  );
}

/* =========================================================
   Create organization entities
   ========================================================= */

export async function createGoalOrganizationEntity<
  K extends GoalOrganizationKind,
>(
  uid: string,
  kind: K,
  parameters: GoalOrganizationCreationParameters,
): Promise<GoalOrganizationEntity<K>> {
  const definition = getDefinition(kind);

  const input = definition.create.parse(
    parameters.input,
  );

  const order = goalOrderSchema.parse(
    parameters.order,
  );

  const reference = newGoalOrganizationDocument(
    uid,
    kind,
  );

  const timestamp = new Date().toISOString();

  const entity = definition.document.parse({
    ...input,

    id: reference.id,
    userId: uid,

    version: 1,
    createdAt: timestamp,
    updatedAt: timestamp,

    order,
  });

  return runTransaction(db, async (transaction) => {
    await assertDocumentsAbsent(
      transaction,
      [reference],
    );

    transaction.set(
      reference,
      serializeGoalDocument(
        entity,
        definition.document,
      ),
    );

    return entity;
  });
}

/* =========================================================
   Edit organization entities
   ========================================================= */

export async function updateGoalOrganizationEntity<
  K extends GoalOrganizationKind,
>(
  uid: string,
  kind: K,
  entityId: string,
  parameters: GoalOrganizationUpdateParameters,
): Promise<GoalOrganizationEntity<K>> {
  const definition = getDefinition(kind);

  const input = definition.update.parse(
    parameters.input,
  );

  const reference = goalOrganizationDocument(
    uid,
    kind,
    entityId,
  );

  return runTransaction(db, async (transaction) => {
    const entity = await readTransactionEntity(
      transaction,
      reference,
      uid,
      kind,
      parameters.expectedVersion,
    );

    if (entity.archivedAt !== undefined) {
      throw new GoalOperationError(
        "organization_entity_archived",
      );
    }

    const candidate = definition.document.parse({
      ...entity,
      ...input,
    });

    const previousData = serializeGoalDocument(
      entity,
      definition.document,
    );

    const candidateData = serializeGoalDocument(
      candidate,
      definition.document,
    );

    if (
      JSON.stringify(previousData) ===
      JSON.stringify(candidateData)
    ) {
      return entity;
    }

    const updated = definition.document.parse({
      ...candidate,

      version: entity.version + 1,
      updatedAt: getMutationTimestamp(entity),
    });

    transaction.set(
      reference,
      serializeGoalDocument(
        updated,
        definition.document,
      ),
    );

    return updated;
  });
}

/* =========================================================
   Archive and restore organization entities
   ========================================================= */

export async function transitionGoalOrganizationArchival<
  K extends GoalOrganizationKind,
>(
  uid: string,
  kind: K,
  entityId: string,
  parameters: GoalOrganizationArchivalParameters,
): Promise<GoalOrganizationEntity<K>> {
  const definition = getDefinition(kind);

  const reference = goalOrganizationDocument(
    uid,
    kind,
    entityId,
  );

  return runTransaction(db, async (transaction) => {
    const entity = await readTransactionEntity(
      transaction,
      reference,
      uid,
      kind,
      parameters.expectedVersion,
    );

    const isArchived =
      entity.archivedAt !== undefined;

    if (isArchived === parameters.archived) {
      return entity;
    }

    const timestamp = getMutationTimestamp(entity);

    const updated = definition.document.parse({
      ...entity,

      version: entity.version + 1,
      updatedAt: timestamp,

      archivedAt: parameters.archived
        ? timestamp
        : undefined,
    });

    transaction.set(
      reference,
      serializeGoalDocument(
        updated,
        definition.document,
      ),
    );

    return updated;
  });
}

/* =========================================================
   Reorder organization entities
   ========================================================= */

export async function reorderGoalOrganizationEntities<
  K extends GoalOrganizationKind,
>(
  uid: string,
  kind: K,
  items: readonly GoalOrganizationReorderItem[],
): Promise<GoalOrganizationEntity<K>[]> {
  const definition = getDefinition(kind);

  const requested = items.map((item) => ({
    id: item.id,
    expectedVersion: goalVersionSchema.parse(
      item.expectedVersion,
    ),
  }));

  const requestedIds = new Set(
    requested.map((item) => item.id),
  );

  if (requestedIds.size !== requested.length) {
    throw new GoalOperationError(
      "duplicate_organization_entity",
    );
  }

  if (requested.length > 500) {
    throw new GoalOperationError(
      "organization_reorder_limit_exceeded",
    );
  }

  const activeEntities =
    await listGoalOrganizationEntities(uid, kind);

  if (
    activeEntities.length !== requested.length ||
    activeEntities.some(
      (entity) => !requestedIds.has(entity.id),
    )
  ) {
    throw new GoalConflictError();
  }

  if (requested.length === 0) {
    return [];
  }

  const references = requested.map((item) =>
    goalOrganizationDocument(
      uid,
      kind,
      item.id,
    ),
  );

  return runTransaction(db, async (transaction) => {
    const entities = await Promise.all(
      references.map((reference, index) =>
        readTransactionEntity(
          transaction,
          reference,
          uid,
          kind,
          requested[index].expectedVersion,
        ),
      ),
    );

    if (
      entities.some(
        (entity) => entity.archivedAt !== undefined,
      )
    ) {
      throw new GoalConflictError();
    }

    const updatedEntities = entities.map(
      (entity, index) => {
        const order = goalOrderSchema.parse(index);

        if (entity.order === order) {
          return entity;
        }

        return definition.document.parse({
          ...entity,

          order,
          version: entity.version + 1,
          updatedAt: getMutationTimestamp(entity),
        });
      },
    );

    updatedEntities.forEach((entity, index) => {
      if (
        entity.version === entities[index].version
      ) {
        return;
      }

      transaction.set(
        references[index],
        serializeGoalDocument(
          entity,
          definition.document,
        ),
      );
    });

    return updatedEntities;
  });
}
