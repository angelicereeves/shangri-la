"use client";

import { useEffect, useState } from "react";

import {
  Clock,
  Pause,
  Play,
} from "lucide-react";

import type {
  GrowthPracticeTimer,
} from "@/types/growth/practice";

import {
  formatPracticeDuration,
  getPracticeTimerDuration,
} from "../../shared/practicePresentation";

interface PracticeTimerDisplayProps {
  timer: GrowthPracticeTimer;
}

export default function PracticeTimerDisplay({
  timer,
}: PracticeTimerDisplayProps) {
  const [now, setNow] = useState(() => Date.now());

  const running = timer.status === "running";

  useEffect(() => {
    if (!running) {
      return;
    }

    const update = () => setNow(Date.now());

    const interval = window.setInterval(update, 1000);

    window.addEventListener("focus", update);
    document.addEventListener(
      "visibilitychange",
      update,
    );

    return () => {
      window.clearInterval(interval);

      window.removeEventListener("focus", update);

      document.removeEventListener(
        "visibilitychange",
        update,
      );
    };
  }, [running]);

  const duration = getPracticeTimerDuration(
    timer,
    now,
  );

  return (
    <div className="min-w-0 space-y-5 rounded-2xl border border-primary/20 bg-primary/5 p-5 text-center sm:p-8">
      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
        <Clock
          aria-hidden="true"
          className="h-7 w-7"
        />
      </div>

      <div className="space-y-2">
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ${
            running
              ? "bg-primary/10 text-primary"
              : "bg-warning/10 text-warning"
          }`}
        >
          {running ? (
            <Play className="h-3 w-3" />
          ) : (
            <Pause className="h-3 w-3" />
          )}

          {running ? "In progress" : "Paused"}
        </span>

        <h3 className="break-words text-lg font-semibold">
          {timer.title}
        </h3>
      </div>

      <p
        role="timer"
        aria-label="Elapsed practice time"
        className="text-4xl font-semibold tracking-tight tabular-nums sm:text-6xl"
      >
        {formatPracticeDuration(duration, true)}
      </p>

      <p className="text-xs leading-relaxed text-muted">
        Your timer is saved automatically and can
        continue while you use other workspaces.
      </p>
    </div>
  );
}
