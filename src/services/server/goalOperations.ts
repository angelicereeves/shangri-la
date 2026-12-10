import "server-only";

import { z } from "zod";
import {
  goalDateKeySchema as date, goalEntityIdSchema as id,
  goalOrderSchema as order, goalVersionSchema as version,
} from "@/lib/validation/goalPrimitives";
import * as goals from "../goalService";
import * as children from "../goalChildMutationService";
import * as organization from "../goalOrganizationService";
import * as writing from "../goalPersonalWritingService";
import * as recurring from "../goalRecurringDefinitionService";
import { generateGoalRecurringOccurrence } from "../goalRecurringOccurrenceService";
import { updateGoalMeasurement } from "../goalMeasurementEditingService";
import { persistGoalProgress } from "../goalProgressService";
import { assertPersistedGoalHistory } from "./goalIntegrity";

function operation<Args extends unknown[], Result>(
  schema: z.ZodType<Args>,
  handler: (uid: string, ...args: Args) => Promise<Result>,
) {
  return (uid: string, input: unknown) => handler(uid, ...schema.parse(input));
}

function goalOperation<Args extends [string, ...unknown[]], Result>(
  schema: z.ZodType<Args>,
  handler: (uid: string, ...args: Args) => Promise<Result>,
) {
  return operation(schema, async (uid, ...args) => {
    await assertPersistedGoalHistory(uid, args[0]);
    return handler(uid, ...args);
  });
}

const object = z.strictObject;
const tuple = z.tuple;
const input = z.unknown();
const archived = z.boolean();
const goalMutation = object({ expectedVersion: version, input, effectiveDateKey: date });
const childFields = { expectedGoalVersion: version, input, effectiveDateKey: date };
const createChild = tuple([id, object({ ...childFields, order })]);
const mutateChild = tuple([id, object({ ...childFields, entityId: id, expectedVersion: version })]);
const childKind = z.enum(["milestone", "action"]);
const writingKind = z.enum(["reflections", "checkIns", "reviews"]);
const organizationKind = z.enum(["goalCategories", "goalVisions", "goalValues", "goalAspirations"]);

export const goalOperations = {
  createGoal: operation(tuple([object({ input, effectiveDateKey: date, order })]), goals.createGoal),
  updateGoal: goalOperation(tuple([id, goalMutation]), goals.updateGoal),
  transitionGoalLifecycle: goalOperation(tuple([id, goalMutation]), goals.transitionGoalLifecycle),
  transitionGoalArchival: goalOperation(tuple([id, goalMutation]), goals.transitionGoalArchival),
  updateGoalMeasurement: goalOperation(tuple([id, object({
    expectedVersion: version, configuration: input, effectiveDateKey: date,
  })]), updateGoalMeasurement),
  persistGoalProgress: goalOperation(tuple([id, z.enum(["create", "correct", "void", "restore"]), object({
    expectedGoalVersion: version, asOfDateKey: date, input,
  })]), persistGoalProgress),
  createGoalMilestone: goalOperation(createChild, children.createGoalMilestone),
  mutateGoalMilestone: goalOperation(mutateChild, children.mutateGoalMilestone),
  createGoalAction: goalOperation(createChild, children.createGoalAction),
  mutateGoalAction: goalOperation(mutateChild, children.mutateGoalAction),
  reorderGoalChildren: goalOperation(tuple([id, object({
    kind: childKind, expectedGoalVersion: version, orderedIds: z.array(id),
  })]), children.reorderGoalChildren),
  updateGoalMilestoneWeighting: goalOperation(tuple([id, object({
    expectedGoalVersion: version, effectiveDateKey: date,
    weightingMode: z.enum(["equal", "custom"]),
    weights: z.array(object({ milestoneId: id, weight: z.number() })),
  })]), children.updateGoalMilestoneWeighting),
  createGoalOrganizationEntity: operation(tuple([organizationKind, object({ input, order })]),
    organization.createGoalOrganizationEntity),
  updateGoalOrganizationEntity: operation(tuple([organizationKind, id, object({ input, expectedVersion: version })]),
    organization.updateGoalOrganizationEntity),
  transitionGoalOrganizationArchival: operation(tuple([organizationKind, id, object({ archived, expectedVersion: version })]),
    organization.transitionGoalOrganizationArchival),
  reorderGoalOrganizationEntities: operation(tuple([organizationKind, z.array(object({ id, expectedVersion: version }))]),
    organization.reorderGoalOrganizationEntities),
  createGoalPersonalWriting: goalOperation(tuple([id, writingKind, input, version]), writing.createGoalPersonalWriting),
  updateGoalPersonalWriting: goalOperation(tuple([id, writingKind, id, version, version, input]), writing.updateGoalPersonalWriting),
  transitionGoalPersonalWritingArchival: goalOperation(tuple([id, writingKind, id, version, version, archived]), writing.transitionGoalPersonalWritingArchival),
  createGoalRecurringDefinition: operation(tuple([input]), recurring.createGoalRecurringDefinition),
  updateGoalRecurringDefinition: operation(tuple([id, version, input]), recurring.updateGoalRecurringDefinition),
  transitionGoalRecurringDefinitionArchival: operation(tuple([id, version, archived]), recurring.transitionGoalRecurringDefinitionArchival),
  generateGoalRecurringOccurrence: operation(tuple([id, object({ dateKey: date, expectedVersion: version, order })]),
    generateGoalRecurringOccurrence),
};

export type GoalOperation = keyof typeof goalOperations;
