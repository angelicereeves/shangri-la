"use client";

import ConfirmationDialog from "./ConfirmationDialog";

import type {
  useConfirmationDialog,
} from "@/hooks/useConfirmationDialog";

interface Props {
  controller: ReturnType<
    typeof useConfirmationDialog
  >;
}

export default function ConfirmationDialogHost({
  controller,
}: Props) {
  const configuration =
    controller.configuration;

  if (!configuration) {
    return null;
  }

  return (
    <ConfirmationDialog
      {...configuration}
      open={controller.isOpen}
      onConfirm={controller.confirm}
      onCancel={controller.cancel}
    />
  );
}
