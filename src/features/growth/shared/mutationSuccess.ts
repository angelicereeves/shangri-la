import type {
  GrowthOperationType,
} from "@/types/growth/operations";

const SUCCESS_MESSAGES: Readonly<Record<string, string>> = {
  "learning.createItem": "Learning item created",
  "learning.updateItem": "Learning item updated",
  "learning.archiveItem": "Learning item archived",
  "learning.restoreItem": "Learning item restored",
  "learning.setProgress": "Learning progress updated",
  "learning.setProgressMode": "Tracking method updated",
  "learning.setStatus": "Learning status updated",
  "learning.createUnit": "Learning unit created",
  "learning.updateUnit": "Learning unit updated",
  "learning.archiveUnit": "Learning unit archived",
  "learning.restoreUnit": "Learning unit restored",
};

export function getGrowthMutationSuccessMessage(
  operation: GrowthOperationType,
): string {
  return (
    SUCCESS_MESSAGES[operation] ??
    "Changes saved successfully"
  );
}
