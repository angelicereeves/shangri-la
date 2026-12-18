import "server-only";

import type {
  GrowthPathAggregateMembershipInput,
} from "./pathAggregateMembership";

import type {
  GrowthPathAggregateCapacity,
} from "./pathAggregateCapacity";

import type {
  GrowthPathAggregateOrdering,
} from "./pathAggregateOrdering";

import type {
  GrowthPathDependencyGraph,
} from "./pathAggregateDependencies";

import type {
  GrowthPathAggregateProgress,
} from "./pathAggregateProgress";

import type {
  GrowthLoadedPathStep,
} from "./pathPersistence";

/* =========================================================
   Authoritative aggregate document contracts

   Keep the membership input structurally independent
   from its derived aggregate projections.
========================================================= */

export type GrowthPathAggregateDocuments =
  GrowthPathAggregateMembershipInput;

/* =========================================================
   Validated aggregate projections
========================================================= */

export interface GrowthPathAggregateProjections {
  readonly capacity: GrowthPathAggregateCapacity;

  readonly ordering: GrowthPathAggregateOrdering;

  readonly dependencies: GrowthPathDependencyGraph;

  readonly progress: GrowthPathAggregateProgress;
}

/* =========================================================
   Authoritatively loaded development path aggregate
========================================================= */

export interface GrowthLoadedPathAggregate {
  readonly documents: GrowthPathAggregateDocuments;

  readonly projections: GrowthPathAggregateProjections;
}

/* =========================================================
   Authoritative aggregate step mutation target

   The selected step must originate from the loaded
   aggregate's own authoritative step collection.
========================================================= */

export interface GrowthLoadedPathAggregateStepTarget {
  readonly aggregate: GrowthLoadedPathAggregate;

  readonly step: GrowthLoadedPathStep;
}
