import { z } from "zod";

import {
  GROWTH_SORT_DIRECTIONS,
  GROWTH_FAVORITE_FILTERS,
  GROWTH_SEARCH_MODES,
  GROWTH_COMMON_SORT_FIELDS,
} from "@/types/growth/queries";

import {
  growthEntityIdSchema,
  growthDateKeySchema,
  growthPageSizeSchema,
  growthTitleSchema,
} from "./primitives";

import {
  growthOrganizationReferenceSchema,
} from "./common";

/* =========================================================
   Filters
========================================================= */

export const growthArchiveFilterSchema =
  z.enum(["active", "archived", "all"]);

export const growthFavoriteFilterSchema =
  z.enum(GROWTH_FAVORITE_FILTERS);

export const growthSearchQuerySchema =
  z.strictObject({
    text: growthTitleSchema,

    mode: z.enum(GROWTH_SEARCH_MODES),
  });

export const growthOrganizationFilterSchema =
  z.strictObject({
    reference: growthOrganizationReferenceSchema,

    includeDescendants: z.boolean(),
  });

export const growthTagFilterSchema =
  z.strictObject({
    tagId: growthEntityIdSchema,
  });

export const growthDateRangeFilterSchema =
  z.strictObject({
    startDate: growthDateKeySchema,

    endDate: growthDateKeySchema,
  }).refine(
    (range) =>
      range.startDate <= range.endDate,
    {
      message: "End date cannot precede start date.",
      path: ["endDate"],
    },
  );

/* =========================================================
   Sorting
========================================================= */

export const growthCommonSortSchema =
  z.strictObject({
    field: z.enum(GROWTH_COMMON_SORT_FIELDS),

    direction: z.enum(GROWTH_SORT_DIRECTIONS),
  });

/* =========================================================
   Cursor values
========================================================= */

export const growthCursorValueSchema = z.union([
  z.string().max(1000),

  z.number().finite(),

  z.boolean(),

  z.null(),
]);

export const growthPaginationCursorSchema =
  z.strictObject({
    values: z
      .array(growthCursorValueSchema)
      .min(1)
      .max(10),

    documentId: growthEntityIdSchema,

    queryFingerprint: z
      .string()
      .min(1)
      .max(256),
  });

/* =========================================================
   Pagination
========================================================= */

export const growthPaginationShape = {
  pageSize: growthPageSizeSchema.optional(),

  cursor: growthPaginationCursorSchema.optional(),
};

export const growthPaginationRequestSchema =
  z.strictObject(growthPaginationShape);
