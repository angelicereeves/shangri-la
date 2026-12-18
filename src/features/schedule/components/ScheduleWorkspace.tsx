"use client";


import ScrollSection from "@/components/shared/ScrollSection";

import { useState } from "react";

import { useSchedule } from "@/hooks/useSchedule";

import { useScheduleSelection } from "@/features/schedule/hooks/useScheduleSelection";

import ScheduleHeader from "./shared/ScheduleHeader";
import ScheduleNavigation from "./shared/ScheduleNavigation";
import ScheduleLoadingState from "./shared/ScheduleLoadingState";
import ScheduleErrorState from "./shared/ScheduleErrorState";
import ScheduleDisabledState from "./shared/ScheduleDisabledState";

import DailyScheduleView from "./daily/DailyScheduleView";
import WeeklyScheduleView from "./weekly/WeeklyScheduleView";
import ScheduleTemplatesView from "./templates/ScheduleTemplatesView";
import ScheduleHistoryView from "./history/ScheduleHistoryView";

/* =========================================================
   Schedule workspace
========================================================= */

export default function ScheduleWorkspace() {
  const {
    availability,
    loading,
    saving,
    ready,
    error,
    refresh,
    clearError,
  } = useSchedule();

  const {
    activeView,
    selectView,
  } = useScheduleSelection();

  const [refreshing, setRefreshing] = useState(false);


  /* =======================================================
     Manual synchronization
  ======================================================= */

  async function handleRefresh(): Promise<void> {
    if (refreshing || saving) {
      return;
    }

    setRefreshing(true);

    try {
      await refresh();
    } catch {
      // The provider manages normalized schedule errors.
    } finally {
      setRefreshing(false);
    }
  }

  /* =======================================================
     Initial loading
  ======================================================= */

  if (
    availability === "initializing" ||
    (loading && !ready)
  ) {
    return <ScheduleLoadingState />;
  }

  /* =======================================================
     Disabled module
  ======================================================= */

  if (availability === "disabled") {
    return <ScheduleDisabledState />;
  }

  /* =======================================================
     Initialization failure
  ======================================================= */

  if (!ready && error) {
    return (
      <ScheduleErrorState
        onRetry={handleRefresh}
        retrying={refreshing}
      />
    );
  }

  if (!ready) {
    return <ScheduleLoadingState />;
  }

  /* =======================================================
     Active schedule view
  ======================================================= */

  function renderActiveView() {
    switch (activeView) {
      case "today":
        return <DailyScheduleView />;

      case "weekly":
        return <WeeklyScheduleView />;

      case "templates":
        return <ScheduleTemplatesView />;

      case "history":
        return <ScheduleHistoryView />;
    }
  }

  /* =======================================================
     Workspace
  ======================================================= */

  return (
    <div className="mx-auto w-full min-w-0 max-w-7xl space-y-4 pb-4 sm:space-y-6">

      {/* Workspace header */}

      <ScheduleHeader
        activeView={activeView}
        saving={saving}
        refreshing={refreshing}
        onRefresh={handleRefresh}
      />

      {/* Workspace navigation */}

      <ScheduleNavigation
        activeView={activeView}
        onViewChange={selectView}
      />

      {/* Recoverable errors */}

      {error && (
        <ScheduleErrorState
          compact
          onRetry={handleRefresh}
          onDismiss={clearError}
          retrying={refreshing}
        />
      )}

      {/* Background operation announcements */}

      <div
        className="sr-only"
        role="status"
        aria-live="polite"
      >
        {saving
          ? "Saving schedule changes."
          : refreshing
            ? "Refreshing your schedule."
            : ""}
      </div>

      {/* Active workspace content */}

      <ScrollSection
        trigger={activeView}
        scrollOnMount={false}
        label="Schedule content"
        className="min-w-0"
      >
        {renderActiveView()}
      </ScrollSection>

    </div>
  );
}