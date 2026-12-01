import {
  Leaf,
  LoaderCircle,
} from "lucide-react";

interface LoadingScreenProps {
  message?: string;
}

export default function LoadingScreen({
  message = "Preparing your sanctuary...",
}: LoadingScreenProps) {
  return (
    <main className="paradise-background flex min-h-dvh items-center justify-center p-6">
      <div
        role="status"
        aria-live="polite"
        className="text-center"
      >
        <div className="theme-gradient mx-auto mb-6 flex size-20 items-center justify-center rounded-3xl text-white">
          <Leaf size={38} />
        </div>

        <h1 className="text-3xl">
          Shangri-La
        </h1>

        <p className="mt-3 font-serif text-lg italic text-muted">
          Progress, not perfection.
        </p>

        <div className="mt-8 flex items-center justify-center gap-3 text-primary">
          <LoaderCircle
            size={20}
            className="animate-spin"
            aria-hidden="true"
          />

          <p className="text-sm font-medium">
            {message}
          </p>
        </div>
      </div>
    </main>
  );
}