"use client";

import { useContext } from "react";

import {
  ScheduleContext,
} from "@/providers/ScheduleProvider";

import type {
  ScheduleContextValue,
} from "@/types/scheduleState";

/* =========================================================
   Schedule context hook
========================================================= */

export function useSchedule(): ScheduleContextValue {
  const context = useContext(
    ScheduleContext
  );

  if (!context) {
    throw new Error(
      "useSchedule must be used within a ScheduleProvider."
    );
  }

  return context;
}