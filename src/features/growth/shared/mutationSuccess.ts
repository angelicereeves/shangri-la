import type {
  GrowthOperationType,
} from "@/types/growth/operations";

const SUCCESS_MESSAGES: Readonly<Record<string, string>> = {
  "personal.createInterest": "Interest created",
  "personal.updateInterest": "Interest updated",
  "personal.archiveInterest": "Interest archived",
  "personal.restoreInterest": "Interest restored",
  "personal.createDevelopmentArea": "Development area created",
  "personal.updateDevelopmentArea": "Development area updated",
  "personal.archiveDevelopmentArea": "Development area archived",
  "personal.restoreDevelopmentArea": "Development area restored",
  "path.createPath": "Development path created",
  "path.updatePath": "Development path updated",
  "path.setStatus": "Path status updated",
  "path.archivePath": "Development path archived",
  "path.restorePath": "Development path restored",
  "path.createStep": "Development step added",
  "path.updateStep": "Development step updated",
  "path.setStepStatus": "Step status updated",
  "path.archiveStep": "Development step archived",
  "path.restoreStep": "Development step restored",
  "path.reorderStep": "Development steps reordered",
  "path.setStepDependencies": "Prerequisites updated",
  "practice.recordSession": "Practice session recorded",
  "practice.correctSession": "Practice session corrected",
  "practice.voidSession": "Practice session voided",
  "practice.restoreSession": "Practice session restored",
  "practice.startTimer": "Practice timer started",
  "practice.pauseTimer": "Practice timer paused",
  "practice.resumeTimer": "Practice timer resumed",
  "practice.finishTimer": "Practice session saved",
  "practice.discardTimer": "Practice timer discarded",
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
