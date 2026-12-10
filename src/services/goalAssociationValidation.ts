import type { Transaction } from "firebase/firestore";

import type { GoalAssociations } from "@/types/goals";

import {
  goalOrganizationDocument,
  type GoalOrganizationCollectionName,
} from "@/lib/firebase/goalReferences";

import {
  deserializeGoalDocument,
} from "@/lib/firebase/goalSerialization";

import {
  goalCategoryDocumentSchema,
  goalVisionDocumentSchema,
  goalValueDocumentSchema,
  goalAspirationDocumentSchema,
} from "@/lib/validation/goalOrganization";

interface AssociationReference {
  kind: GoalOrganizationCollectionName;
  id: string;
}

export class GoalAssociationReferenceError extends Error {
  constructor(
    readonly kind: GoalOrganizationCollectionName,
    readonly entityId: string,
    readonly reason: "missing" | "archived",
  ) {
    super(
      reason === "archived"
        ? "An associated item has been archived. Select an active item instead."
        : "An associated item is no longer available. Review your selections.",
    );

    this.name = "GoalAssociationReferenceError";
  }
}

/* =========================================================
   Association reference extraction
   ========================================================= */

function collectReferences(
  associations: GoalAssociations,
): AssociationReference[] {
  const references: AssociationReference[] = [];

  if (associations.categoryId !== undefined) {
    references.push({
      kind: "goalCategories",
      id: associations.categoryId,
    });
  }

  for (const id of associations.visionIds) {
    references.push({
      kind: "goalVisions",
      id,
    });
  }

  for (const id of associations.valueIds) {
    references.push({
      kind: "goalValues",
      id,
    });
  }

  for (const id of associations.aspirationIds) {
    references.push({
      kind: "goalAspirations",
      id,
    });
  }

  return references;
}

function referenceKey(
  reference: AssociationReference,
): string {
  return JSON.stringify([
    reference.kind,
    reference.id,
  ]);
}

/* =========================================================
   Transactional reference validation
   ========================================================= */

export async function validateNewGoalAssociations(
  transaction: Transaction,
  uid: string,
  next: GoalAssociations,
  previous?: GoalAssociations,
): Promise<void> {
  const existing = new Set(
    previous
      ? collectReferences(previous).map(referenceKey)
      : [],
  );

  const added = collectReferences(next).filter(
    (reference) =>
      !existing.has(referenceKey(reference)),
  );

  for (const reference of added) {
    if (!(await isActiveAssociation(transaction, uid, reference))) {
      throw new GoalAssociationReferenceError(reference.kind, reference.id, "archived");
    }
  }
}

export async function resolveActiveGoalAssociations(
  transaction: Transaction,
  uid: string,
  associations: GoalAssociations,
): Promise<GoalAssociations> {
  const active = new Set<string>();
  for (const reference of collectReferences(associations)) {
    if (await isActiveAssociation(transaction, uid, reference)) {
      active.add(referenceKey(reference));
    }
  }

  const includes = (kind: GoalOrganizationCollectionName, id: string) =>
    active.has(referenceKey({ kind, id }));
  const categoryId = associations.categoryId;
  return {
    ...associations,
    categoryId: categoryId && includes("goalCategories", categoryId) ? categoryId : undefined,
    visionIds: associations.visionIds.filter((id) => includes("goalVisions", id)),
    valueIds: associations.valueIds.filter((id) => includes("goalValues", id)),
    aspirationIds: associations.aspirationIds.filter((id) => includes("goalAspirations", id)),
  };
}

async function isActiveAssociation(
  transaction: Transaction,
  uid: string,
  reference: AssociationReference,
): Promise<boolean> {
  const snapshot = await transaction.get(
    goalOrganizationDocument(
      uid,
      reference.kind,
      reference.id,
    ),
  );

  if (!snapshot.exists()) {
    throw new GoalAssociationReferenceError(
      reference.kind,
      reference.id,
      "missing",
    );
  }

  const entity = (() => {
    switch (reference.kind) {
      case "goalCategories":
        return deserializeGoalDocument(
          snapshot,
          goalCategoryDocumentSchema,
          uid,
        );

      case "goalVisions":
        return deserializeGoalDocument(
          snapshot,
          goalVisionDocumentSchema,
          uid,
        );

      case "goalValues":
        return deserializeGoalDocument(
          snapshot,
          goalValueDocumentSchema,
          uid,
        );

      case "goalAspirations":
        return deserializeGoalDocument(
          snapshot,
          goalAspirationDocumentSchema,
          uid,
        );
    }
  })();

  return entity.archivedAt === undefined;
}
