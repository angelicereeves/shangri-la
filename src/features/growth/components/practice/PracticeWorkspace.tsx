"use client";

import { useMemo, useState } from "react";
import { usePracticeDay } from "../../hooks/usePracticeDay";

import {
  LoaderCircle,
  Plus,
  RefreshCw,
  Timer,
} from "lucide-react";

import ScrollSection from "@/components/shared/ScrollSection";
import PaginationControls from "@/components/shared/PaginationControls";

import { useCollectionPagination } from "@/hooks/useCollectionPagination";

import type { GrowthPracticeSession } from "@/types/growth/practice";

import { useGrowthMutationContext } from "../../providers/GrowthMutationProvider";

import { useGrowthPractice } from "../../hooks/useGrowthPractice";
import { useGrowthPracticeTimer } from "../../hooks/useGrowthPracticeTimer";
import { useGrowthOrganization } from "../../hooks/useGrowthOrganization";
import { useGrowthSkills } from "../../hooks/useGrowthSkills";
import { useGrowthLearning } from "../../hooks/useGrowthLearning";

import { buildOrganizationHierarchy } from "../../shared/organizationHierarchy";

import {
  filterPracticeSessions,
  getPracticeStatistics,
  type PracticeFilters,
} from "../../shared/practicePresentation";

import PracticeStatistics from "./PracticeStatistics";
import PracticeEditor from "./PracticeEditor";
import PracticeTimerControls from "./PracticeTimerControls";
import PracticeTimerDisplay from "./PracticeTimerDisplay";
import PracticeSessionCard from "./PracticeSessionCard";
import PracticeLifecycleEditor from "./PracticeLifecycleEditor";

import PracticeSessionDetails from "./PracticeSessionDetails";

import {
  createGrowthAssociationIndex,
} from "../../shared/associationPresentation";

import {
  getGrowthOrganizationOptions,
  getGrowthTagOptions,
} from "../../shared/organizationSelection";

type Selection =
  | { mode: "record" | "timer" }
  | {
      mode: "correct" | "lifecycle" | "details";
      original: GrowthPracticeSession;
    };

export default function PracticeWorkspace() {
  const mutation = useGrowthMutationContext();
  const { refreshRevision } = mutation;

  const sessions = useGrowthPractice({ refreshRevision });
  const timer = useGrowthPracticeTimer({ refreshRevision });

  const organization = useGrowthOrganization({
    archive: "all",
    refreshRevision,
  });

  const skills = useGrowthSkills({
    archive: "all",
    refreshRevision,
  });

  const learning = useGrowthLearning({
    archive: "all",
    refreshRevision,
  });

  const [selection, setSelection] =
    useState<Selection | null>(null);

  const [returnRevision, setReturnRevision] =
    useState(0);

  const [finishingTimerId, setFinishingTimerId] =
    useState<string | null>(null);

  const finishingTimer =
    timer.data != null &&
    finishingTimerId === timer.data.timerId;

  const [filters, setFilters] =
    useState<PracticeFilters>({
      search: "",
      status: "recorded",
      source: "all",
    });

  const hierarchy = useMemo(() => {
    const snapshot = organization.data;

    if (!snapshot) {
      return null;
    }

    return buildOrganizationHierarchy({
      domains: snapshot.domains.map((record) => record.entity),
      categories: snapshot.categories.map((record) => record.entity),
      subcategories: snapshot.subcategories.map((record) => record.entity),
      tags: snapshot.tags.map((record) => record.entity),
    });
  }, [organization.data]);

  const associationsReady =
    organization.isReady &&
    skills.isReady &&
    learning.isReady &&
    hierarchy !== null &&
    hierarchy.orphanedCategories.length === 0 &&
    hierarchy.orphanedSubcategories.length === 0;

  const associationIndex = useMemo(
    () => createGrowthAssociationIndex({
      organizationOptions: hierarchy
        ? getGrowthOrganizationOptions(hierarchy)
        : [],
      tagOptions: hierarchy
        ? getGrowthTagOptions(hierarchy)
        : [],
      skills: skills.data ?? [],
      organizationReady:
        organization.isReady &&
        hierarchy !== null &&
        hierarchy.orphanedCategories.length === 0 &&
        hierarchy.orphanedSubcategories.length === 0,
      skillsReady: skills.isReady,
    }),
    [
      hierarchy,
      organization.isReady,
      skills.data,
      skills.isReady,
    ],
  );

  const locked =
    mutation.isSaving || mutation.hasPendingRetry;

  const actionsDisabled =
    locked ||
    !sessions.isReady ||
    finishingTimer ||
    selection !== null;

  const original =
    selection && "original" in selection
      ? selection.original
      : undefined;

  const current = original
    ? sessions.data?.find(
        (session) => session.id === original.id,
      )
    : undefined;

  const versionCurrent =
    !original ||
    current?.version === original.version;

  usePracticeDay();
  const statistics = getPracticeStatistics(
    sessions.data ?? [],
  );

  const visible = filterPracticeSessions(
    sessions.data ?? [],
    filters,
  );

  const {
    pagination,
    changePage,
    changePageSize,
    resetPage,
  } = useCollectionPagination(visible, 12);

  function open(next: Selection) {
    if (
      selection ||
      finishingTimer ||
      mutation.hasUnresolvedOperation()
    ) {
      return;
    }

    mutation.clearError();
    setSelection(next);
  }

  function close() {
    setSelection(null);
    mutation.clearError();
    setReturnRevision((value) => value + 1);
  }

  function refresh() {
    sessions.refresh();
    timer.refresh();
    organization.refresh();
    skills.refresh();
    learning.refresh();
  }

  const errors = [
    sessions.error,
    timer.error,
    organization.error,
    skills.error,
    learning.error,
  ].filter(Boolean);

  const loading =
    sessions.loading ||
    timer.loading ||
    organization.loading ||
    skills.loading ||
    learning.loading;

  return (
    <section className="min-w-0 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold">
            Your practice
          </h2>

          <p className="mt-1 text-sm text-muted">
            Build skills through consistent,
            intentional practice.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="button-primary inline-flex items-center gap-2"
            disabled={
              actionsDisabled || !associationsReady
            }
            onClick={() => open({ mode: "record" })}
          >
            <Plus className="h-4 w-4" />
            Record practice
          </button>

          <button
            type="button"
            className="button-secondary inline-flex items-center gap-2"
            disabled={
              actionsDisabled ||
              !associationsReady ||
              !timer.isReady ||
              timer.data !== null
            }
            onClick={() => open({ mode: "timer" })}
          >
            <Timer className="h-4 w-4" />
            Start timer
          </button>

          <button
            type="button"
            className="button-secondary inline-flex items-center gap-2"
            disabled={locked || loading}
            onClick={refresh}
          >
            <RefreshCw
              className={`h-4 w-4 ${
                loading ? "animate-spin" : ""
              }`}
            />
            Refresh
          </button>
        </div>
      </div>

      {errors.length > 0 && (
        <div
          role="alert"
          className="space-y-3 rounded-xl border border-danger/30 bg-danger/5 p-4"
        >
          {errors.map((error, index) => (
            <p key={index} className="text-sm text-danger">
              {error}
            </p>
          ))}

          <p className="text-xs text-muted">
            Previously loaded information may be outdated.
          </p>

          <button
            type="button"
            className="button-secondary"
            disabled={locked || loading}
            onClick={refresh}
          >
            Try again
          </button>
        </div>
      )}

      {loading && !sessions.data && (
        <p
          role="status"
          className="flex items-center justify-center gap-3 rounded-2xl border border-border bg-surface p-10 text-muted"
        >
          <LoaderCircle className="h-5 w-5 animate-spin" />
          Loading practice...
        </p>
      )}

      {sessions.data && (
        <PracticeStatistics statistics={statistics} />
      )}

      {timer.data && (
        selection ? (
          <PracticeTimerDisplay timer={timer.data} />
        ) : (
          <PracticeTimerControls
            key={timer.data.timerId}
            timer={timer.data}
            canSubmit={timer.isReady}
            finishing={finishingTimer}
            onFinishingChange={(value) =>
              setFinishingTimerId(
                value ? timer.data?.timerId ?? null : null,
              )
            }
          />
        )
      )}

      {selection &&
        selection.mode !== "details" &&
        selection.mode !== "lifecycle" &&
        hierarchy &&
        skills.data &&
        learning.data && (
          <ScrollSection
            trigger={original?.id ?? selection.mode}
            force
          >
            <PracticeEditor
              key={original?.id ?? selection.mode}
              mode={selection.mode}
              original={original}
              hierarchy={hierarchy}
              skills={skills.data}
              learningItems={learning.data}
              canSubmit={
                sessions.isReady &&
                associationsReady &&
                versionCurrent &&
                (
                  selection.mode !== "timer" ||
                  (timer.isReady && timer.data === null)
                )
              }
              onClose={close}
            />
          </ScrollSection>
        )}

      {selection?.mode === "lifecycle" && (
        <ScrollSection trigger={selection.original.id} force>
          <PracticeLifecycleEditor
            key={selection.original.id}
            original={selection.original}
            canSubmit={
              sessions.isReady && versionCurrent
            }
            onClose={close}
          />
        </ScrollSection>
      )}

      {selection?.mode === "details" && (
        <ScrollSection trigger={selection.original.id} force>
          <PracticeSessionDetails
            key={selection.original.id}
            sessionId={selection.original.id}
            refreshRevision={refreshRevision}
            associationIndex={associationIndex}
            learningItems={learning.data ?? []}
            learningReady={learning.isReady}
            onClose={close}
          />
        </ScrollSection>
      )}

      {sessions.data && (
        <ScrollSection
          trigger={returnRevision}
          scrollOnMount={false}
          className="space-y-4"
        >
          <div className="space-y-3 rounded-2xl border border-border bg-surface p-4">
            <input
              type="search"
              aria-label="Search practice sessions"
              placeholder="Search practice, notes and reflections..."
              className="input-field w-full"
              value={filters.search}
              onChange={(event) => {
                setFilters((previous) => ({
                  ...previous,
                  search: event.target.value,
                }));
                resetPage();
              }}
            />

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1">
                <span className="field-label">Status</span>

                <select
                  className="input-field w-full"
                  value={filters.status}
                  onChange={(event) => {
                    setFilters((previous) => ({
                      ...previous,
                      status: event.target.value as
                        PracticeFilters["status"],
                    }));
                    resetPage();
                  }}
                >
                  <option value="recorded">Recorded</option>
                  <option value="voided">Voided</option>
                  <option value="all">All sessions</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="field-label">Source</span>

                <select
                  className="input-field w-full"
                  value={filters.source}
                  onChange={(event) => {
                    setFilters((previous) => ({
                      ...previous,
                      source: event.target.value as
                        PracticeFilters["source"],
                    }));
                    resetPage();
                  }}
                >
                  <option value="all">All sources</option>
                  <option value="manual">Manual</option>
                  <option value="timer">Timer</option>
                </select>
              </label>
            </div>
          </div>

          <div className="flex items-center justify-between">
            <h3 className="font-semibold">
              Practice library
            </h3>

            <span className="text-sm text-muted">
              {visible.length} sessions
            </span>
          </div>

          {visible.length === 0 ? (
            <div className="rounded-3xl border border-border bg-surface p-10 text-center">
              <Timer className="mx-auto mb-4 h-10 w-10 text-primary" />

              <h3 className="font-semibold">
                {sessions.data.length === 0
                  ? "Every session counts"
                  : "No matching sessions"}
              </h3>

              <p className="mt-2 text-sm text-muted">
                {sessions.data.length === 0
                  ? "Start a timer or record your first practice session."
                  : "Try changing your search or filters."}
              </p>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
              {pagination.items.map((session) => (
                <PracticeSessionCard
                  key={session.id}
                  session={session}
                  disabled={actionsDisabled}
                  canEdit={associationsReady}
                  onEdit={() => {
                    if (associationsReady) {
                      open({
                        mode: "correct",
                        original: session,
                      });
                    }
                  }}
                  onDetails={() =>
                    open({
                      mode: "details",
                      original: session,
                    })
                  }
                  onLifecycle={() =>
                    open({
                      mode: "lifecycle",
                      original: session,
                    })
                  }
                />
              ))}
            </div>
          )}

          <PaginationControls
            pagination={pagination}
            locale="en"
            itemLabel="practice sessions"
            navigationLabel="Practice library pagination"
            onPageChange={changePage}
            onPageSizeChange={changePageSize}
          />
        </ScrollSection>
      )}
    </section>
  );
}
