import { z } from "zod";

import {
  DATA_EXPORT_CATEGORY_IDS,
} from "@/config/dataExport";

/* =========================================================
   Export Request Validation
========================================================= */

export const dataExportCategorySchema = z.enum(
  DATA_EXPORT_CATEGORY_IDS
);

export const dataExportCategoriesSchema = z
  .array(dataExportCategorySchema)
  .min(1, "Select at least one export category.")
  .max(DATA_EXPORT_CATEGORY_IDS.length)
  .refine(
    (categories) =>
      new Set(categories).size === categories.length,
    {
      message: "Export categories must be unique.",
    }
  );

export const dataExportRequestSchema =
  z.discriminatedUnion("scope", [
    z.strictObject({
      scope: z.literal("all"),
    }),

    z.strictObject({
      scope: z.literal("selected"),
      categories: dataExportCategoriesSchema,
    }),
  ]);

export type DataExportRequest = z.infer<
  typeof dataExportRequestSchema
>;
