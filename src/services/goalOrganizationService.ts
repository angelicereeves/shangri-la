import {
  doc,
  type Transaction,
  type DocumentReference,
} from "firebase/firestore";
import { getDocFromServer, getDocsFromServer, runTransaction } from "@/lib/firebase/goalStore";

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
  runGoalVersionedTransaction,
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

async function runOrganizationOrderTransaction<T>(
  uid: string,
  kind: GoalOrganizationKind,
  operation: (transaction: Transaction, order: OrganizationOrder) => Promise<T>,
  attempts = 1,
): Promise<T> {
  const reference = doc(db, "users", uid, "goalOrganizationOrder", kind);

  for (let attempt = 1; ; attempt += 1) {
    const snapshot = await getDocFromServer(reference);
    const expected = snapshot.exists() ? goalVersionSchema.parse(snapshot.data().version) : 0;
    try {
      return await runGoalVersionedTransaction(reference, expected, async (transaction) => {
        const state = (await transaction.get(reference)).data();
        if ((state?.version ?? 0) !== expected) throw new GoalConflictError();

        // Existing collections initialize their high-water mark on the first write.
        const nextOrder = state
          ? goalOrderSchema.parse(state.nextOrder)
          : (await listGoalOrganizationEntities(uid, kind, { includeArchived: true }))
              .reduce((next, entity) => Math.max(next, entity.order + 1), 0);

        return operation(transaction, {
          nextOrder,
          write(order = nextOrder) {
            transaction.set(reference, {
              version: goalVersionSchema.parse(expected + 1),
              nextOrder: goalOrderSchema.parse(order),
            });
          },
        });
      });
    } catch (error) {
      if (!(error instanceof GoalConflictError) || attempt >= attempts) throw error;
    }
  }
}

interface OrganizationOrder {
  nextOrder: number;
  write(order?: number): void;
}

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

  return runOrganizationOrderTransaction(uid, kind, async (transaction, advanceOrder) => {
    await assertDocumentsAbsent(transaction, [reference]);

    const timestamp = new Date().toISOString();
    const entity = definition.document.parse({
      ...input,
      id: reference.id,
      userId: uid,
      version: 1,
      createdAt: timestamp,
      updatedAt: timestamp,
      order: Math.max(order, advanceOrder.nextOrder),
    });

    advanceOrder.write(entity.order + 1);
    transaction.set(
      reference,
      serializeGoalDocument(
        entity,
        definition.document,
      ),
    );

    return entity;
  }, 5);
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

  return runTransaction(async (transaction) => {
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

  return runOrganizationOrderTransaction(uid, kind, async (transaction, advanceOrder) => {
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

    const orderOccupied = !parameters.archived &&
      (await listGoalOrganizationEntities(uid, kind)).some(({ order }) => order === entity.order);

    const timestamp = getMutationTimestamp(entity);

    const updated = definition.document.parse({
      ...entity,

      version: entity.version + 1,
      updatedAt: timestamp,

      order: orderOccupied ? advanceOrder.nextOrder : entity.order,
      archivedAt: parameters.archived
        ? timestamp
        : undefined,
    });

    advanceOrder.write(orderOccupied ? updated.order + 1 : undefined);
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

  const references = requested.map((item) =>
    goalOrganizationDocument(
      uid,
      kind,
      item.id,
    ),
  );

  return runOrganizationOrderTransaction(uid, kind, async (transaction, advanceOrder) => {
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

    const changes = updatedEntities.flatMap((entity, index) =>
      entity.version === entities[index].version ? [] : [{ entity, reference: references[index] }],
    );

    if (changes.length + 1 > 500) {
      throw new GoalOperationError("organization_reorder_limit_exceeded");
    }
    if (changes.length > 0) advanceOrder.write();

    for (const { entity, reference } of changes) {
      transaction.set(reference, serializeGoalDocument(entity, definition.document));
    }

    return updatedEntities;
  });
}
