"use client";

import type { ComponentProps } from "react";

import JournalEditor from "./JournalEditor";

import {
  useJournalNavigationGuard,
} from "@/features/journal/hooks/useJournalNavigationGuard";

import type {
  JournalSaveResult,
} from "@/features/journal/hooks/useJournalAutosave";

/* =========================================================
   Component props
========================================================= */

type ProtectedJournalEditorProps =
  ComponentProps<typeof JournalEditor> & {
    flush: () => Promise<JournalSaveResult>;

    cancelScheduledSave: () => void;

    setBusy: (busy: boolean) => void;
  };

/* =========================================================
   Protected journal editor
========================================================= */

export default function ProtectedJournalEditor({
  flush,
  cancelScheduledSave,
  setBusy,
  ...editorProps
}: ProtectedJournalEditorProps) {
  useJournalNavigationGuard({
    isOpen: true,

    isDirty: editorProps.isDirty,

    isSaving:
      editorProps.session.saveStatus === "saving",

    isBusy: editorProps.busy ?? false,

    flush,

    cancelScheduledSave,

    setBusy,
  });

  return (
    <JournalEditor {...editorProps} />
  );
}