"use client";

import {
  formatPracticeDuration,
} from "../../shared/practicePresentation";

import type {
  getOverviewSkillAnalytics,
  getOverviewPracticeActivity,
  getOverviewPracticedSkills,
} from "../../shared/overviewAnalytics";

import { OverviewEmpty } from "./OverviewComponents";

type SkillDistribution =
  ReturnType<typeof getOverviewSkillAnalytics>["distribution"];

type PracticeActivity =
  ReturnType<typeof getOverviewPracticeActivity>;

type PracticedSkills =
  ReturnType<typeof getOverviewPracticedSkills>;

export function SkillDistributionChart({
  distribution,
}: {
  distribution: SkillDistribution;
}) {
  const maximum = Math.max(
    1,
    ...distribution.map(item => item.count),
  );

  return (
    <div
      className="space-y-3"
      role="group"
      aria-label="Skill proficiency distribution"
    >
      {distribution.map(item => (
        <div
          key={item.level}
          className="grid grid-cols-[6.5rem_minmax(0,1fr)_2rem] items-center gap-3"
        >
          <span className="text-xs text-muted">
            {item.label}
          </span>

          <div
            className="h-4 overflow-hidden rounded-md bg-primary/10"
            aria-hidden="true"
          >
            <div
              className={
                item.level === 0
                  ? "h-full rounded-md bg-primary/35"
                  : "h-full rounded-md bg-primary"
              }
              style={{
                width: `${item.count / maximum * 100}%`,
              }}
            />
          </div>

          <span className="text-right text-sm font-medium tabular-nums">
            {item.count}
          </span>
        </div>
      ))}
    </div>
  );
}

export function PracticeActivityChart({
  activity,
}: {
  activity: PracticeActivity;
}) {
  const maximum = Math.max(
    1,
    ...activity.map(day => day.durationMs),
  );

  const total = activity.reduce(
    (sum, day) => sum + day.durationMs,
    0,
  );

  return (
    <div className="space-y-3">
      <div>
        <p className="text-2xl font-semibold">
          {formatPracticeDuration(total)}
        </p>

        <p className="text-xs text-muted">
          Recorded practice over the last seven days
        </p>
      </div>

      <div
        className="grid grid-cols-7 gap-2 sm:gap-3"
        role="group"
        aria-label="Daily practice duration over seven days"
      >
        {activity.map(day => (
          <div
            key={day.date}
            className="min-w-0 space-y-2 text-center"
            aria-label={
              `${day.fullLabel}: ${formatPracticeDuration(day.durationMs)}, ${day.sessions} sessions`
            }
          >
            <div
              className="flex h-36 items-end overflow-hidden rounded-lg bg-primary/5"
              aria-hidden="true"
            >
              <div
                className="w-full rounded-t-md bg-primary"
                style={{
                  height: `${day.durationMs / maximum * 100}%`,
                }}
              />
            </div>

            <p className="text-xs font-medium text-muted">
              {day.label}
            </p>

            <p className="break-words text-[10px] tabular-nums text-muted">
              {formatPracticeDuration(day.durationMs)}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}

export function PracticedSkillsChart({
  skills,
}: {
  skills: PracticedSkills;
}) {
  if (skills.length === 0) {
    return (
      <OverviewEmpty>
        Associate skills with your practice sessions
        to discover where you invest your time.
      </OverviewEmpty>
    );
  }

  const maximum = Math.max(
    1,
    ...skills.map(skill => skill.durationMs),
  );

  return (
    <div className="space-y-4">
      {skills.map(skill => (
        <div
          key={skill.skillId}
          className="space-y-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="min-w-0 break-words font-medium">
              {skill.title}
            </span>

            <span className="text-muted">
              {formatPracticeDuration(skill.durationMs)}
            </span>
          </div>

          <div
            className="h-2 overflow-hidden rounded-full bg-primary/10"
            aria-hidden="true"
          >
            <div
              className="h-full rounded-full bg-primary"
              style={{
                width: `${skill.durationMs / maximum * 100}%`,
              }}
            />
          </div>

          <p className="text-xs text-muted">
            {skill.sessions}{" "}
            {skill.sessions === 1 ? "session" : "sessions"}
          </p>
        </div>
      ))}

      <p className="text-xs leading-relaxed text-muted">
        Sessions associated with multiple skills contribute
        their duration to each skill.
      </p>
    </div>
  );
}
