import {
  Target,
  Plus,
  RefreshCw,
} from "lucide-react";

interface GoalsHeaderProps {
  onCreate?: () => void;
  onRefresh: () => void;
  busy: boolean;
}

export default function GoalsHeader({
  onCreate,
  onRefresh,
  busy,
}: GoalsHeaderProps) {
  return (
    <header className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-center gap-4">
        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          <Target className="h-7 w-7" aria-hidden="true" />
        </div>

        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            Goals
          </h1>

          <p className="mt-1 text-sm leading-relaxed text-muted">
            Turn your aspirations into meaningful progress.
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onRefresh}
          disabled={busy}
          aria-label="Refresh goals"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-primary/15 text-primary transition-colors hover:bg-primary/10 disabled:opacity-50"
        >
          <RefreshCw className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={onCreate}
          disabled={busy || !onCreate}
          className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-on-primary transition-opacity hover:opacity-90 disabled:opacity-50 sm:flex-none"
        >
          <Plus className="h-5 w-5" aria-hidden="true" />
          Create goal
        </button>
      </div>
    </header>
  );
}
