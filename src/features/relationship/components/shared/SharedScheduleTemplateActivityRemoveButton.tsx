"use client";

import { Trash2 } from "lucide-react";

import { useConfirmation } from "@/components/shared/ConfirmationProvider";
import { generateId } from "@/lib/utils/id";

import type {
  SharedScheduleTemplateContent,
} from "@/lib/validation/relationship/projections/schedule";

import {
  createCollaborativeRequest,
  type CollaborativeMutationTarget,
} from "../../client/collaboration/collaborativeRequest";

import {
  createScheduleTemplateActivityRemoveDraft,
} from "../../client/collaboration/scheduleTemplateActivityPayload";

import {
  getScheduleTemplateActivityEligibility,
  type ScheduleCollaborationPermissions,
} from "../../client/collaboration/scheduleEligibility";

import type {
  CollaborativeMutationController,
} from "../../hooks/useCollaborativeMutation";

import {
  useCollaborativeSubmissionGuard,
} from "../../hooks/useCollaborativeSubmissionGuard";

interface Props {
  template: SharedScheduleTemplateContent;
  activityId: string;
  permissions: ScheduleCollaborationPermissions;
  target: CollaborativeMutationTarget;
  mutation: CollaborativeMutationController;
  editingDisabled: boolean;
  resourceUnavailable: boolean;
  editorOpen: boolean;
}

export default function SharedScheduleTemplateActivityRemoveButton({
  template,
  activityId,
  permissions,
  target,
  mutation,
  editingDisabled,
  resourceUnavailable,
  editorOpen,
}: Props) {
  const confirm = useConfirmation();

  const activity = template.activities.find(
    (item) => item.id === activityId,
  );

  const eligible =
    getScheduleTemplateActivityEligibility(
      permissions,
      template,
      activityId,
    ).canRemove;

  const blocked =
    editingDisabled ||
    resourceUnavailable ||
    editorOpen ||
    mutation.busy ||
    mutation.uncertain;

  const submissionFingerprint = JSON.stringify({
    target,
    version: template.version,
    activityId,
    activity,
  });

  const validateSubmission =
    useCollaborativeSubmissionGuard(
      eligible &&
        activity !== undefined &&
        !resourceUnavailable &&
        !editorOpen &&
        !mutation.uncertain,
      submissionFingerprint,
    );

  async function removeActivity() {
    if (
      blocked ||
      !eligible ||
      !activity ||
      mutation.isLocked()
    ) {
      return;
    }

    const request = createCollaborativeRequest(
      target,
      createScheduleTemplateActivityRemoveDraft({
        expectedVersion: template.version,
        activityId,
      }),
      generateId(),
    );

    await mutation.execute(
      request,
      "Activity removed.",
      () =>
        confirm({
          title: "Remove shared activity?",
          description:
            `Remove "${activity.title}" from the owner's shared schedule template?`,
          confirmLabel: "Remove activity",
          cancelLabel: "Keep activity",
          tone: "danger",
        }),
      () =>
        validateSubmission(submissionFingerprint),
    );
  }

  if (!eligible || !activity) return null;

  return (
    <button
      type="button"
      aria-label={`Remove activity: ${activity.title}`}
      disabled={blocked}
      onClick={() => void removeActivity()}
      className="inline-flex items-center justify-center gap-2 rounded-xl border border-red-500/30 px-3 py-2 text-sm font-medium text-red-600 transition-colors hover:bg-red-500/10 disabled:cursor-not-allowed disabled:opacity-50 dark:text-red-400"
    >
      <Trash2 size={16} aria-hidden="true" />
      Remove activity
    </button>
  );
}
