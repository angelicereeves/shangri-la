import "server-only";

import {
  growthPathSchema,
} from "@/lib/validation/growth/paths";

import {
  GROWTH_RESOURCE_DEFINITIONS,
} from "../../../shared/resources/growthResourceDefinitions";

import {
  createGrowthResourceAdapter,
} from "./growthAdapterFactory";

import {
  readGrowthSharedPathSteps,
} from "./growthPathRetrieval";

import {
  projectGrowthPath,
} from "./growthPathProjections";

export const growthPathAdapter =
  createGrowthResourceAdapter({
    definition:
      GROWTH_RESOURCE_DEFINITIONS.path,

    schema: growthPathSchema,

    async project(path, transaction) {
      const steps =
        await readGrowthSharedPathSteps(
          transaction,
          path,
        );

      return projectGrowthPath(
        path,
        steps,
      );
    },
  });
