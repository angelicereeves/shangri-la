import { getDocFromServer } from "@/lib/firebase/goalStore";

import {
  goalRecurringDefinitionDocument,
  goalRecurringOccurrenceDocument,
} from "@/lib/firebase/goalReferences";

import {
  deserializeGoalDocument,
  serializeGoalData,
} from "@/lib/firebase/goalSerialization";

import {
  goalRecurringDefinitionDocumentSchema,
  goalRecurringOccurrenceDocumentSchema,
  type GoalRecurringOccurrence,
} from "@/lib/validation/goalRecurringDefinition";

import {
  goalDateKeySchema,
  goalVersionSchema,
} from "@/lib/validation/goalPrimitives";

import {
  resolveGoalOccurrencePeriod,
} from "@/features/goals/recurrence/goalRecurrenceCalendar";

import {
  createGoalOccurrenceId,
  createGoalOccurrenceIdForDate,
} from "@/features/goals/recurrence/goalOccurrenceIdentity";

import {
  createGoal,
  requireGoal,
  GoalConflictError,
} from "./goalService";

import {
  getGoalRecurringDefinition,
  GoalRecurringDefinitionNotFoundError,
} from "./goalRecurringDefinitionService";
import { resolveActiveGoalAssociations } from "./goalAssociationValidation";

export interface GenerateGoalOccurrenceParameters {
  expectedVersion: number;
  dateKey: string;
  order: number;
}

export class GoalOccurrenceUnavailableError extends Error {
  constructor() {
    super(
      "This recurring definition is not available for the selected date.",
    );

    this.name = "GoalOccurrenceUnavailableError";
  }
}

export async function getGoalRecurringOccurrence(
  uid: string,
  definitionId: string,
  occurrenceId: string,
): Promise<GoalRecurringOccurrence | null> {
  const snapshot = await getDocFromServer(
    goalRecurringOccurrenceDocument(
      uid,
      definitionId,
      occurrenceId,
    ),
  );

  if (!snapshot.exists()) {
    return null;
  }

  const occurrence = deserializeGoalDocument(
    snapshot,
    goalRecurringOccurrenceDocumentSchema,
    uid,
  );

  if (
    occurrence.provenance.definitionId !== definitionId ||
    occurrence.id !==
      createGoalOccurrenceIdForDate(occurrence.provenance.periodStartDateKey)
  ) {
    throw new Error("Invalid recurring occurrence identity.");
  }

  return occurrence;
}

export async function generateGoalRecurringOccurrence(
  uid: string,
  definitionId: string,
  parameters: GenerateGoalOccurrenceParameters,
) {
  const dateKey = goalDateKeySchema.parse(
    parameters.dateKey,
  );

  const expectedVersion = goalVersionSchema.parse(
    parameters.expectedVersion,
  );

  const definition = await getGoalRecurringDefinition(
    uid,
    definitionId,
  );

  if (!definition) {
    throw new GoalRecurringDefinitionNotFoundError();
  }

  if (definition.version !== expectedVersion) {
    throw new GoalConflictError();
  }

  if (definition.archivedAt !== undefined) {
    throw new GoalOccurrenceUnavailableError();
  }

  const period = resolveGoalOccurrencePeriod(
    definition.configuration,
    dateKey,
  );

  if (!period) {
    throw new GoalOccurrenceUnavailableError();
  }

  const occurrenceId = createGoalOccurrenceId(period);

  const existing = await getGoalRecurringOccurrence(
    uid,
    definitionId,
    occurrenceId,
  );

  if (existing) {
    return {
      goal: await requireGoal(uid, existing.goalId),
      occurrence: existing,
      created: false,
    };
  }

  const definitionReference =
    goalRecurringDefinitionDocument(uid, definitionId);

  const occurrenceReference =
    goalRecurringOccurrenceDocument(
      uid,
      definitionId,
      occurrenceId,
    );

  const input = {
    ...definition.template,

    planning: {
      type: "custom",
      periodStartDate: period.periodStartDateKey,
      periodEndDate: period.periodEndDateKey,
      plannedStartDate: period.periodStartDateKey,
      targetDate: period.periodEndDateKey,
      linearPacingEnabled:
        definition.template.planning.linearPacingEnabled,
    },
  };

  try {
    const goal = await createGoal(
      uid,
      {
        input,
        effectiveDateKey: dateKey,
        order: parameters.order,
      },
      {
        async prepareInput(transaction) {
          const [
            definitionSnapshot,
            occurrenceSnapshot,
          ] = await Promise.all([
            transaction.get(definitionReference),
            transaction.get(occurrenceReference),
          ]);

          if (!definitionSnapshot.exists()) {
            throw new GoalRecurringDefinitionNotFoundError();
          }

          const current = deserializeGoalDocument(
            definitionSnapshot,
            goalRecurringDefinitionDocumentSchema,
            uid,
          );

          if (
            current.version !== expectedVersion ||
            current.definitionRevision !==
              definition.definitionRevision
          ) {
            throw new GoalConflictError();
          }

          if (
            current.archivedAt !== undefined ||
            !current.configuration.enabled
          ) {
            throw new GoalOccurrenceUnavailableError();
          }

          if (occurrenceSnapshot.exists()) {
            throw new GoalConflictError();
          }

          return {
            ...input,
            associations: await resolveActiveGoalAssociations(
              transaction, uid, current.template.associations,
            ),
          };
        },

        write(transaction, createdGoal) {
          const occurrence =
            goalRecurringOccurrenceDocumentSchema.parse({
              id: occurrenceId,
              userId: uid,
              goalId: createdGoal.id,

              provenance: {
                definitionId,
                definitionRevision:
                  definition.definitionRevision,
                ...period,
              },

              generatedAt: createdGoal.createdAt,
            });

          transaction.set(
            occurrenceReference,
            serializeGoalData(occurrence),
          );
        },
      },
    );

    const occurrence =
      goalRecurringOccurrenceDocumentSchema.parse({
        id: occurrenceId,
        userId: uid,
        goalId: goal.id,

        provenance: {
          definitionId,
          definitionRevision:
            definition.definitionRevision,
          ...period,
        },

        generatedAt: goal.createdAt,
      });

    return {
      goal,
      occurrence,
      created: true,
    };
  } catch (error) {
    if (error instanceof GoalConflictError) {
      const concurrentOccurrence =
        await getGoalRecurringOccurrence(
          uid,
          definitionId,
          occurrenceId,
        );

      if (concurrentOccurrence) {
        return {
          goal: await requireGoal(
            uid,
            concurrentOccurrence.goalId,
          ),
          occurrence: concurrentOccurrence,
          created: false,
        };
      }
    }

    throw error;
  }
}
