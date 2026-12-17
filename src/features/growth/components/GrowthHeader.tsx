import { Sprout } from "lucide-react";

export default function GrowthHeader() {
  return (
    <header className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-center gap-4">
        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          <Sprout className="h-7 w-7" aria-hidden="true" />
        </div>

        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            Growth
          </h1>

          <p className="mt-1 text-sm leading-relaxed text-muted">
            Develop your abilities, expand your knowledge,
            and invest in who you want to become.
          </p>
        </div>
      </div>
    </header>
  );
}
