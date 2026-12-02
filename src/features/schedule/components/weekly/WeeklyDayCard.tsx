"use client";
import { ArrowRight, Clock, ListChecks } from "lucide-react";
import type { DateKey } from "@/types/common";
import type { WeeklyScheduleDay } from "@/types/schedule";
import { formatScheduleDuration } from "@/features/schedule/utils/statistics";

interface Props { day: WeeklyScheduleDay; today: DateKey; selected: boolean; onOpenDay: (date: DateKey) => void }
export default function WeeklyDayCard({ day, today, selected, onOpenDay }: Props) {
  const { dateKey, schedule, record, statistics } = day;
  const date = new Date(`${dateKey}T12:00:00Z`);
  const weekday = new Intl.DateTimeFormat(undefined, { weekday: "long", timeZone: "UTC" }).format(date);
  const dateLabel = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", timeZone: "UTC" }).format(date);
  const current = dateKey === today;
  const count = schedule.activities.length;
  const eligible = record?.activities.some(({ activity, progress }) => !activity.optional && progress.status !== "cancelled");
  const percentage = eligible && statistics ? statistics.completionPercentage : null;
  const title = schedule.source === "empty" ? "No routine scheduled" : schedule.templateName ?? (schedule.source === "custom" ? "Custom routine" : "Daily routine");
  return <article aria-current={current ? "date" : undefined} className={`flex min-w-0 flex-col rounded-3xl border bg-surface p-5 ${current ? "border-primary ring-1 ring-primary/20" : selected ? "border-primary/40" : "border-border"}`}>
    <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold text-foreground">{weekday} <span className="ml-1 text-sm font-normal text-muted">{dateLabel}</span></h3>{current && <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">Today</span>}</div>
    <div className="mt-4 rounded-2xl bg-surface-secondary p-4"><p className="break-words font-semibold text-foreground">{title}</p><p className="mt-1 text-xs text-muted">{record ? record.finalizedAt ? "Finalized record" : "Saved daily record" : schedule.source === "override" ? "Date-specific routine" : schedule.source === "template" ? "Assigned template" : schedule.source === "custom" ? "Custom schedule" : "Unscheduled"}</p></div>
    <div className="my-4 flex flex-wrap gap-x-4 gap-y-2 text-sm text-muted"><span className="inline-flex items-center gap-2"><ListChecks size={16} aria-hidden="true" />{count} activities</span><span className="inline-flex items-center gap-2"><Clock size={16} aria-hidden="true" />{statistics ? formatScheduleDuration(statistics.plannedMinutes) : "—"}</span></div>
    <div className="mb-5 flex-1">{percentage !== null ? <><div className="mb-2 flex justify-between text-xs text-muted"><span>Required activity progress</span><span className="font-semibold text-foreground">{percentage}%</span></div><div role="progressbar" aria-label={`${weekday} completion`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percentage} className="h-2 overflow-hidden rounded-full bg-surface-secondary"><div className="h-full rounded-full bg-primary" style={{ width: `${percentage}%` }} /></div></> : <p className="text-xs text-muted">{record ? "No required activities to measure" : dateKey > today ? "Upcoming · not recorded" : "No progress recorded"}</p>}</div>
    <button type="button" className="button-secondary w-full justify-between" onClick={() => onOpenDay(dateKey)} aria-label={`View ${weekday}, ${dateLabel}`}>View day <ArrowRight size={17} aria-hidden="true" /></button>
  </article>;
}
