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

export function createProductionRelationshipRegistries() {
  const resources = createResourceAdapterRegistry([
    ...scheduleResourceAdapters,
  ]);

  const operations = createCollaborativeOperationRegistry(
    resources.registry,
    [
      scheduleProgressMutationAdapter,
      scheduleTimingMutationAdapter,
      ...scheduleTemplateMutationAdapters,
      ...scheduleAssignmentMutationAdapters,
    ],
  );

  return Object.freeze({
    resources,
    operations,
  });
}
