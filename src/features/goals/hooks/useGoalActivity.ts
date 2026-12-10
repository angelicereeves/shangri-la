"use client";

import { useCallback } from "react";

import { useAuth } from "@/hooks/useAuth";

import { useGoalQuery } from "./useGoalQuery";

import {
  loadGoalActivity,
} from "../services/goalActivityLoader";

export function useGoalActivity() {
  const { user } = useAuth();
  const uid = user?.uid ?? null;

  const loader = useCallback(
    (signal: AbortSignal) => {
      if (!uid) {
        throw new Error("Authentication required.");
      }

      return loadGoalActivity(uid, signal);
    },
    [uid],
  );

  return useGoalQuery(uid, loader);
}
