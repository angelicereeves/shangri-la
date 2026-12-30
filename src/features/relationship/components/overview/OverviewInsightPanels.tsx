"use client";

import {
  ArrowDownLeft,
  ArrowUpRight,
  CalendarClock,
  LoaderCircle,
  Share2,
  Target,
} from "lucide-react";

import OverviewTodayPanel from "./OverviewTodayPanel";
import OverviewHabitPanel from "./OverviewHabitPanel";

import type { OverviewData } from "./overviewData";
import {
  filterOverviewParticipants,
  getOverviewParticipantName,
} from "./overviewParticipants";
import type { OverviewInsights } from "./overviewInsights";

import {
  getOverviewProgress,
  getOverviewDeadlines,
  getOverviewMilestoneDeadlines,
} from "./overviewMetrics";

import {
  formatDaysUntil,
  formatOverviewDate,
} from "./overviewDates";

interface Props {
  overview: OverviewData;
  insights: OverviewInsights | null;
  loading: boolean;
  error: string | null;
  connectionId: string;
  todayKey: string | null;
  locale?: string;
  onManageSharing: () => void;
  onExploreShared: () => void;
}

export default function OverviewInsightPanels({
  overview,
  insights,
  loading,
  error,
  connectionId,
  todayKey,
  locale,
  onManageSharing,
  onExploreShared,
}: Props) {
  const activeConnections = new Set(
    overview.connections.map((item) => item.id),
  );

  const incoming = filterOverviewParticipants(
    overview.sharedResources,
    overview.connections,
    connectionId,
  );

  function participantName(
    connectionId: string,
    ownerUserId: string,
  ) {
    return getOverviewParticipantName(
      overview.connections,
      connectionId,
      ownerUserId,
    );
  }

  const outgoing = insights?.outgoing?.filter(
    (grant) =>
      grant.connectionId !== null &&
      activeConnections.has(grant.connectionId) &&
      grant.recipientUserId !== null &&
      grant.mode !== "associated" &&
      (!connectionId || grant.connectionId === connectionId),
  ) ?? null;

  const visibleGrantIds = new Set(
    incoming.map((item) => item.grantId),
  );

  const details = filterOverviewParticipants(
    insights?.details.filter(
      (item) => visibleGrantIds.has(item.grantId),
    ) ?? [],
    overview.connections,
    connectionId,
  );

  const detailByGrant = new Map(
    details.map((item) => [item.grantId, item]),
  );

  function resourceOwner(grantId: string): string {
    const detail = detailByGrant.get(grantId);

    return detail
      ? participantName(
          detail.connectionId,
          detail.resource.ownerUserId,
        )
      : "Connected participant";
  }

  const progress = getOverviewProgress(details);

  const deadlines = todayKey
    ? [
        ...getOverviewDeadlines(details, todayKey),
        ...getOverviewMilestoneDeadlines(details, todayKey),
      ].sort(
        (left, right) =>
          left.daysUntil - right.daysUntil ||
          left.title.localeCompare(right.title),
      )
    : [];

  const collaborative = incoming.filter(
    (item) => item.permissions.canCollaborate,
  ).length;

  const incomplete =
    insights !== null &&
    (insights.failedCount > 0 || insights.omittedCount > 0);

  return (
    <div className="space-y-6">
      <section className="surface-card p-5 sm:p-6">
        <div className="mb-5 flex items-center gap-3">
          <Share2 size={23} className="text-primary" aria-hidden="true" />
          <div>
            <h3 className="text-xl font-bold text-foreground">
              Sharing together
            </h3>
            <p className="mt-1 text-sm text-muted">
              What you share and what others share with you.
            </p>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <article className="rounded-2xl border border-border bg-surface-secondary p-5">
            <ArrowDownLeft
              size={24}
              className="mb-3 text-primary"
              aria-hidden="true"
            />

            <p className="text-sm text-muted">
              Shared with you
            </p>

            <p className="mt-2 text-3xl font-bold text-foreground">
              {incoming.length}
            </p>

            <p className="mt-2 text-sm text-muted">
              {collaborative} collaborative
              {" · "}
              {incoming.length - collaborative} view-only
            </p>

            <button
              type="button"
              className="button-secondary mt-4 w-full"
              onClick={onExploreShared}
            >
              Explore incoming resources
            </button>
          </article>

          <article className="rounded-2xl border border-border bg-surface-secondary p-5">
            <ArrowUpRight
              size={24}
              className="mb-3 text-primary"
              aria-hidden="true"
            />

            <p className="text-sm text-muted">
              Active outgoing grants
            </p>

            <p className="mt-2 text-3xl font-bold text-foreground">
              {outgoing === null ? "—" : outgoing.length}
            </p>

            <p className="mt-2 text-sm text-muted">
              {outgoing === null
                ? loading
                  ? "Loading your sharing permissions…"
                  : "Sharing totals unavailable."
                : `${outgoing.filter((grant) => grant.mode === "collaborative").length} collaborative grants`}
            </p>

            <button
              type="button"
              className="button-secondary mt-4 w-full"
              onClick={onManageSharing}
            >
              Manage outgoing sharing
            </button>
          </article>
        </div>
      </section>

      {loading ? (
        <div
          role="status"
          className="surface-card flex items-center gap-3 p-6 text-muted"
        >
          <LoaderCircle
            size={20}
            className="animate-spin motion-reduce:animate-none"
            aria-hidden="true"
          />
          Loading shared progress and upcoming targets…
        </div>
      ) : error ? (
        <div role="alert" className="surface-card p-5 text-sm text-muted">
          {error}
        </div>
      ) : (
        <>
          {incomplete && (
            <p role="status" className="rounded-xl border border-border bg-surface p-4 text-sm text-muted">
              Showing available insights.
              {" "}
              {insights.failedCount > 0 &&
                `${insights.failedCount} resource details could not be loaded. `}
              {insights.omittedCount > 0 &&
                `${insights.omittedCount} additional resources are available in Shared With Me.`}
            </p>
          )}

          <OverviewTodayPanel
            getParticipantName={participantName}
            details={details}
            todayKey={todayKey}
            onExplore={onExploreShared}
          />

          <OverviewHabitPanel
            getParticipantName={participantName}
            details={details}
            todayKey={todayKey}
            onExplore={onExploreShared}
          />

          <div className="grid gap-6 xl:grid-cols-2">
            <section className="surface-card p-5 sm:p-6">
              <div className="mb-5 flex items-center gap-3">
                <Target size={23} className="text-primary" aria-hidden="true" />
                <div>
                  <h3 className="text-xl font-bold text-foreground">
                    Progress together
                  </h3>
                  <p className="mt-1 text-sm text-muted">
                    Actual progress from available shared resources.
                  </p>
                </div>
              </div>

              {progress.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-border p-6 text-sm text-muted">
                  No shared completion percentages are currently available.
                </div>
              ) : (
                <div className="space-y-3">
                  {progress.slice(0, 6).map((item) => (
                    <article
                      key={item.grantId}
                      className="rounded-2xl border border-border bg-surface-secondary p-4"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="break-words font-semibold text-foreground">
                            {item.title}
                          </p>
                          <p className="mt-1 text-xs capitalize text-muted">
                            {item.module}
                          </p>
                          <p className="mt-1 text-xs text-muted">
                            {resourceOwner(item.grantId)}
                          </p>
                        </div>

                        <span className="font-bold tabular-nums text-primary">
                          {item.percentage}%
                        </span>
                      </div>

                      <div
                        role="progressbar"
                        aria-label={`${item.title} completion`}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={item.percentage}
                        className="mt-4 h-2.5 overflow-hidden rounded-full bg-surface"
                      >
                        <div
                          className="h-full rounded-full bg-primary"
                          style={{ width: `${item.percentage}%` }}
                        />
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>

            <section className="surface-card p-5 sm:p-6">
              <div className="mb-5 flex items-center gap-3">
                <CalendarClock size={23} className="text-primary" aria-hidden="true" />
                <div>
                  <h3 className="text-xl font-bold text-foreground">
                    Upcoming shared targets
                  </h3>
                  <p className="mt-1 text-sm text-muted">
                    Shared Goal and Growth targets within the next 30 days.
                  </p>
                </div>
              </div>

              {!todayKey ? (
                <p role="status" className="text-sm text-muted">
                  Loading your calendar…
                </p>
              ) : deadlines.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-border p-6 text-sm text-muted">
                  No upcoming targets found in the available shared details.
                </div>
              ) : (
                <div className="space-y-3">
                  {deadlines.slice(0, 6).map((item) => (
                    <article
                      key={item.grantId}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface-secondary p-4"
                    >
                      <div className="min-w-0">
                        <p className="break-words font-semibold text-foreground">
                          {item.title}
                        </p>

                        <p className="mt-1 text-sm text-muted">
                          {formatOverviewDate(item.date, locale)}
                        </p>

                        {item.resourceGrantId &&
                        item.connectionId &&
                        item.ownerUserId && (
                          <p className="mt-1 text-xs text-muted">
                            {participantName(
                              item.connectionId,
                              item.ownerUserId,
                            )}
                          </p>
                        )}
                      </div>

                      <span className="rounded-full bg-primary-soft px-3 py-1.5 text-xs font-semibold text-primary">
                        {formatDaysUntil(item.daysUntil)}
                      </span>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
