import { Plus, Sprout } from "lucide-react";

interface HabitsEmptyStateProps {
  title: string;
  description: string;
  onCreate?: () => void;
}

export default function HabitsEmptyState({
  title,
  description,
  onCreate,
}: HabitsEmptyStateProps) {
  return (
    <section className="flex flex-col items-center rounded-3xl border border-dashed border-primary/20 bg-primary/5 px-6 py-16 text-center">
      <div className="mb-5 flex h-20 w-20 items-center justify-center rounded-full bg-primary/10 text-primary">
        <Sprout className="h-10 w-10" />
      </div>

      <h2 className="text-xl font-semibold">
        {title}
      </h2>

      <p className="mt-3 max-w-md text-sm leading-relaxed text-muted">
        {description}
      </p>

      {onCreate && (
        <button
          type="button"
          onClick={onCreate}
          className="mt-6 inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-medium text-on-primary transition-opacity hover:opacity-90"
        >
          <Plus className="h-4 w-4" />
          Create your first habit
        </button>
      )}
    </section>
  );
}