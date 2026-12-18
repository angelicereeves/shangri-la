"use client";

import { useState } from "react";

import { useNavigationGuard } from "@/hooks/useNavigationGuard";

import type {
  GrowthView,
} from "../components/GrowthNavigation";

export function useGrowthWorkspace() {
  const { requestNavigation } = useNavigationGuard();

  const [activeView, setActiveView] =
    useState<GrowthView>("overview");

  function navigate(view: GrowthView) {
    if (view === activeView) {
      return;
    }

    void requestNavigation(() => {
      setActiveView(view);
    });
  }

  return {
    activeView,
    navigate,
  };
}
