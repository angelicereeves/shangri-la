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

import {
  goalResourceAdapters,
} from "./adapters/goalAdapters";

import {
  growthResourceAdapters,
} from "./adapters/growthProductionAdapters";

import {
  goalProgressMutationAdapters,
} from "../collaboration/adapters/goalProgressAdapter";

import {
  goalConfigurationMutationAdapter,
} from "../collaboration/adapters/goalConfigurationAdapter";

import {
  goalChildMutationAdapters,
} from "../collaboration/adapters/goalChildAdapter";

import {
  growthSkillConfigurationAdapter,
} from "../collaboration/growth/growthSkillConfigurationAdapter";

import {
  growthSimpleConfigurationAdapters,
} from "../collaboration/growth/growthSimpleConfigurationAdapters";

import {
  growthLearningCollaborativeAdapters,
} from "../collaboration/growth/growthLearningCollaborativeAdapters";

import {
  growthPathCollaborativeAdapters,
} from "../collaboration/growth/growthPathCollaborativeAdapters";

export function createProductionRelationshipRegistries() {
  const resources = createResourceAdapterRegistry([
    ...scheduleResourceAdapters,
    ...habitResourceAdapters,
    ...goalResourceAdapters,
    ...growthResourceAdapters,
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
      ...goalProgressMutationAdapters,
      goalConfigurationMutationAdapter,
      ...goalChildMutationAdapters,
      growthSkillConfigurationAdapter,
      ...growthSimpleConfigurationAdapters,
      ...growthLearningCollaborativeAdapters,
      ...growthPathCollaborativeAdapters,
    ],
  );

  return Object.freeze({
    resources,
    operations,
  });
}
