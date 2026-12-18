"use client";

import { useEffect, useState } from "react";

// Invalidate local calendar summaries without refetching unchanged sessions.
export function usePracticeDay(snapshot?: readonly unknown[]) {
  const [day, setDay] = useState(() => new Date());

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;

    function schedule() {
      clearTimeout(timer);
      const now = new Date();
      setDay(now);
      const midnight = new Date(now);
      midnight.setHours(24, 0, 0, 0);
      timer = setTimeout(schedule, midnight.getTime() - now.getTime());
    }

    schedule();
    document.addEventListener("visibilitychange", schedule);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", schedule);
    };
  }, [snapshot]);

  return day;
}
