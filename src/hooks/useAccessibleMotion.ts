"use client";

import {
  useReducedMotion,
} from "motion/react";

import { useTheme } from "@/hooks/useTheme";

export function useAccessibleMotion() {
  const {
    reducedMotion,
  } = useTheme();

  const systemReducedMotion =
    useReducedMotion();

  return (
    reducedMotion ||
    systemReducedMotion === true
  );
}