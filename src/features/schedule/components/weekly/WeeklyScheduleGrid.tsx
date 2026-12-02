import type { DateKey } from "@/types/common";
import type { WeeklyScheduleDay } from "@/types/schedule";
import WeeklyDayCard from "./WeeklyDayCard";

interface Props { days: WeeklyScheduleDay[]; today: DateKey; selectedDate: DateKey; onOpenDay: (date: DateKey) => void }
export default function WeeklyScheduleGrid({ days, today, selectedDate, onOpenDay }: Props) {
  return <section aria-label="Days of the week" className="space-y-4"><div><h2 className="text-xl font-semibold text-foreground">Daily routines</h2><p className="mt-1 text-sm text-muted">Open any day to view its detailed schedule.</p></div><div className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3">{days.map(day => <WeeklyDayCard key={day.dateKey} day={day} today={today} selected={day.dateKey === selectedDate} onOpenDay={onOpenDay} />)}</div></section>;
}
