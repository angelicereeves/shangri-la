"use client";

import {
  useEffect,
  useState,
} from "react";

export function useClock(
  intervalMs = 1000
): Date | null {
  const [now, setNow] =
    useState<Date | null>(null);

  useEffect(() => {
    function updateClock() {
      setNow(new Date());
    }

    updateClock();

    const interval = window.setInterval(
      updateClock,
      Math.max(1000, intervalMs)
    );

    function handleVisibilityChange() {
      if (
        document.visibilityState === "visible"
      ) {
        updateClock();
      }
    }

    document.addEventListener(
      "visibilitychange",
      handleVisibilityChange
    );

    return () => {
      window.clearInterval(interval);

      document.removeEventListener(
        "visibilitychange",
        handleVisibilityChange
      );
    };
  }, [intervalMs]);

  return now;
}