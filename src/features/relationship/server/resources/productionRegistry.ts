import "server-only";

import {
  createResourceAdapterRegistry,
} from "./adapterRegistry";

import {
  createCollaborativeOperationRegistry,
} from "../collaboration/collaborativeOperationRegistry";

import {
  scheduleResourceAdapters,
} from "./adapters/scheduleAdapters";

import {
  scheduleProgressMutationAdapter,
} from "../collaboration/adapters/scheduleProgressAdapter";

import {
  scheduleTemplateMutationAdapters,
} from "../collaboration/adapters/scheduleTemplateAdapter";

import {
  scheduleAssignmentMutationAdapters,
} from "../collaboration/adapters/scheduleAssignmentAdapter";

import {
  scheduleTimingMutationAdapter,
} from "../collaboration/adapters/scheduleTimingAdapter";

import {
  habitResourceAdapters,
} from "./adapters/habitAdapters";

import {
  habitProgressMutationAdapter,
  habitCorrectionMutationAdapter,
} from "../collaboration/adapters/habitProgressAdapter";

import {
  habitConfigurationMutationAdapter,
} from "../collaboration/adapters/habitConfigurationAdapter";

export function createProductionRelationshipRegistries() {
  const resources = createResourceAdapterRegistry([
    ...scheduleResourceAdapters,
    ...habitResourceAdapters,
  ]);

  const operations = createCollaborativeOperationRegistry(
    resources.registry,
    [
      scheduleProgressMutationAdapter,
      scheduleTimingMutationAdapter,
      habitProgressMutationAdapter,
      habitCorrectionMutationAdapter,
      habitConfigurationMutationAdapter,
      ...scheduleTemplateMutationAdapters,
      ...scheduleAssignmentMutationAdapters,
    ],
  );

  return Object.freeze({
    resources,
    operations,
  });
}
