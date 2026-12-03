"use client";

import {
  BookOpen,
  Plus,
  LockKeyhole,
} from "lucide-react";

import PageHeader from "@/components/layout/PageHeader";

interface JournalHeaderProps {
  onNewEntry: () => void;
  disabled?: boolean;
}

export default function JournalHeader({
  onNewEntry,
  disabled = false,
}: JournalHeaderProps) {
  return (
    <PageHeader
      eyebrow="Your personal space"
      title="Journal"
      description="Make space for your thoughts, reflect on your experiences, and discover more about yourself."
      icon={BookOpen}
      actions={
        <button
          type="button"
          onClick={onNewEntry}
          disabled={disabled}
          className="button-primary inline-flex items-center justify-center gap-2 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Plus className="h-5 w-5" />
          New entry
        </button>
      }
    >
      <div className="mt-4 flex items-start gap-2 text-sm leading-relaxed text-muted">
        <LockKeyhole className="mt-0.5 h-4 w-4 shrink-0 text-primary" />

        <span>
          Your journal entries are not shared
          with other user accounts.
        </span>
      </div>
    </PageHeader>
  );
}