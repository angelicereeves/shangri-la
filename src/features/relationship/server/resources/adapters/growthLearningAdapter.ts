import "server-only";

import {
  growthLearningItemSchema,
} from "@/lib/validation/growth/learning";

import {
  GROWTH_RESOURCE_DEFINITIONS,
} from "../../../shared/resources/growthResourceDefinitions";

import {
  createGrowthResourceAdapter,
} from "./growthAdapterFactory";

import {
  readGrowthSharedLearningUnits,
} from "./growthLearningRetrieval";

import {
  projectGrowthLearningItem,
} from "./growthLearningProjections";

export const growthLearningAdapter =
  createGrowthResourceAdapter({
    definition:
      GROWTH_RESOURCE_DEFINITIONS.learningItem,

    schema: growthLearningItemSchema,

    async project(item, transaction) {
      const units =
        await readGrowthSharedLearningUnits(
          transaction,
          item,
        );

      return projectGrowthLearningItem(
        item,
        units,
      );
    },
  });
