import {
  DATA_EXPORT_CATEGORY_IDS,
  type DataExportCategoryId,
} from "@/config/dataExport";

import {
  dataExportRequestSchema,
} from "@/lib/validation/dataExport";

export function resolveExportCategories(
  request: unknown
): DataExportCategoryId[] {
  const validated =
    dataExportRequestSchema.parse(request);

  if (validated.scope === "all") {
    return [...DATA_EXPORT_CATEGORY_IDS];
  }

  const selected = new Set(
    validated.categories
  );

  return DATA_EXPORT_CATEGORY_IDS.filter(
    (category) => selected.has(category)
  );
}
