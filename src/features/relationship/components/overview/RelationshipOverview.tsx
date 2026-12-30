"use client";

import { useState } from "react";

import OverviewInsightPanels from "./OverviewInsightPanels";
import OverviewActivityPanel from "./OverviewActivityPanel";
import { useOverviewInsights } from "./useOverviewInsights";

import {
  ArrowDownLeft,
  ArrowRight,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  Gift,
  Heart,
  Inbox,
  LoaderCircle,
  RefreshCw,
  Share2,
  ShieldCheck,
  Sparkles,
  Target,
  UserPlus,
  Users,
} from "lucide-react";

import type { LucideIcon } from "lucide-react";

import { useRegionalClock } from "@/hooks/useRegionalClock";

import type {
  RelationshipSection,
} from "../RelationshipNavigation";

import {
  useRelationshipOverview,
} from "./useRelationshipOverview";

import {
  formatDaysUntil,
  formatOverviewDate,
  getUpcomingRelationshipDates,
} from "./overviewDates";

interface RelationshipOverviewProps {
  userId: string;
  onNavigate: (
    section: RelationshipSection,
    module?: "schedule" | "habits" | "goals" | "growth" | "",
  ) => void;
}

const modules = [
  {
    id: "schedule",
    title: "Schedule",
    description: "Make time for what matters.",
    icon: CalendarDays,
    color: "#3b82f6",
  },
  {
    id: "habits",
    title: "Habits",
    description: "Build better routines together.",
    icon: CheckCircle2,
    color: "#10b981",
  },
  {
    id: "goals",
    title: "Goals",
    description: "Celebrate every step forward.",
    icon: Target,
    color: "#f59e0b",
  },
  {
    id: "growth",
    title: "Growth",
    description: "Keep learning and evolving.",
    icon: BookOpen,
    color: "#8b5cf6",
  },
] as const;

function initials(name: string): string {
  return name.trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("") || "?";
}

function MetricCard({
  label,
  value,
  icon: Icon,
  onClick,
}: {
  label: string;
  value: number;
  icon: LucideIcon;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="surface-card group flex min-w-0 flex-col gap-4 p-5 text-left transition-colors hover:border-primary"
    >
      <div className="flex items-center justify-between">
        <div className="rounded-xl bg-primary-soft p-3 text-primary">
          <Icon size={20} aria-hidden="true" />
        </div>

        <ChevronRight
          size={17}
          className="text-muted transition-transform group-hover:translate-x-1"
          aria-hidden="true"
        />
      </div>

      <div>
        <p className="text-3xl font-bold tabular-nums text-foreground">
          {value}
        </p>
        <p className="mt-1 text-sm text-muted">
          {label}
        </p>
      </div>
    </button>
  );
}

export default function RelationshipOverview({
  userId,
  onNavigate,
}: RelationshipOverviewProps) {
  const clock = useRegionalClock();
  const query = useRelationshipOverview(
    userId,
    clock.dateKey,
  );

  const data = query.data;

  const [selectedConnection, setSelectedConnection] =
    useState("");

  const connectionFilter = data?.connections.some(
    (connection) => connection.id === selectedConnection,
  ) ? selectedConnection : "";

  const insights = useOverviewInsights(
    userId,
    data,
    connectionFilter,
    clock.dateKey,
  );

  const visibleResources = data?.sharedResources.filter(
    (resource) =>
      !connectionFilter ||
      resource.connectionId === connectionFilter,
  ) ?? [];

  const visibleRecords = data?.records.filter(
    (record) =>
      !connectionFilter ||
      record.connectionId === connectionFilter,
  ) ?? [];

  const upcoming = data && clock.dateKey
    ? getUpcomingRelationshipDates(
        visibleRecords,
        clock.dateKey,
      )
    : [];

  const pending = data?.invitations.filter(
    (invitation) =>
      clock.now !== null &&
      Date.parse(invitation.expiresAt) >
        clock.now.getTime(),
  ) ?? [];

  return (
    <div className="space-y-6">
      <section className="relative overflow-hidden rounded-3xl border border-border bg-surface p-6 sm:p-8">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-16 -top-24 h-80 w-80 rounded-full bg-primary/10 blur-3xl"
        />

        <div className="relative flex flex-wrap items-start justify-between gap-6">
          <div className="max-w-2xl">
            <div className="mb-4 inline-flex items-center gap-2 rounded-full bg-primary-soft px-3 py-1.5 text-xs font-semibold text-primary">
              <Heart size={14} aria-hidden="true" />
              Your shared life
            </div>

            <h2 className="text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
              Better together.
            </h2>

            <p className="mt-3 max-w-xl leading-relaxed text-muted">
              Stay connected to the people who matter,
              celebrate your milestones, and make
              meaningful progress together.
            </p>

            {clock.fullDate && (
              <p className="mt-4 flex items-center gap-2 text-sm text-muted">
                <CalendarDays size={16} aria-hidden="true" />
                {clock.fullDate}
              </p>
            )}
          </div>

          <button
            type="button"
            className="button-secondary"
            disabled={query.loading}
            onClick={query.refresh}
          >
            <RefreshCw
              size={17}
              aria-hidden="true"
              className={query.loading ? "animate-spin motion-reduce:animate-none" : ""}
            />
            Refresh
          </button>
        </div>

        <div className="relative mt-6 flex flex-wrap gap-3">
          <button
            type="button"
            className="button-primary"
            onClick={() => onNavigate("connections")}
          >
            <UserPlus size={18} aria-hidden="true" />
            Connect with someone
          </button>

          <button
            type="button"
            className="button-secondary"
            onClick={() => onNavigate("sharing")}
          >
            <Share2 size={17} aria-hidden="true" />
            Manage sharing
          </button>
        </div>
      </section>

      {query.loading && (
        <div
          role="status"
          className="surface-card flex items-center justify-center gap-3 p-12 text-muted"
        >
          <LoaderCircle
            size={22}
            className="animate-spin motion-reduce:animate-none"
            aria-hidden="true"
          />
          Loading your shared life…
        </div>
      )}

      {query.error && (
        <div role="alert" className="surface-card p-6">
          <h3 className="font-semibold text-foreground">
            Overview unavailable
          </h3>
          <p className="mt-2 text-sm text-muted">
            {query.error}
          </p>
          <button
            type="button"
            className="button-secondary mt-4"
            onClick={query.refresh}
          >
            Try again
          </button>
        </div>
      )}

      {data && (
        <>
          {data.connections.length > 0 && (
            <section className="surface-card flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5">
              <div>
                <h3 className="font-semibold text-foreground">
                  Your shared perspective
                </h3>
                <p className="mt-1 text-sm text-muted">
                  Explore everyone together or focus on one connection.
                </p>
              </div>

              <label className="flex min-w-0 flex-wrap items-center gap-3 text-sm text-muted">
                <span>Focus on</span>
                <select
                  value={connectionFilter}
                  onChange={(event) =>
                    setSelectedConnection(event.target.value)
                  }
                  className="min-w-40 max-w-full rounded-xl border border-border bg-surface px-4 py-3 text-sm text-foreground"
                >
                  <option value="">Everyone</option>
                  {data.connections.map((connection) => (
                    <option
                      key={connection.id}
                      value={connection.id}
                    >
                      {connection.participant?.displayName ??
                        data.records.find(
                          (record) =>
                            record.connectionId === connection.id,
                        )?.name ??
                        "Connected account"}
                    </option>
                  ))}
                </select>
              </label>
            </section>
          )}

          <section
            aria-label="Relationship statistics"
            className="grid grid-cols-2 gap-3 xl:grid-cols-4"
          >
            <MetricCard
              label="Relationships"
              value={data.records.length}
              icon={Heart}
              onClick={() => onNavigate("relationships")}
            />

            <MetricCard
              label="Active connections"
              value={data.connections.length}
              icon={Users}
              onClick={() => onNavigate("connections")}
            />

            <MetricCard
              label="Shared with you"
              value={visibleResources.length}
              icon={ArrowDownLeft}
              onClick={() => onNavigate("shared-with-me")}
            />

            <MetricCard
              label="Collaborative access"
              value={visibleResources.filter(
                (resource) =>
                  resource.permissions.canCollaborate,
              ).length}
              icon={Sparkles}
              onClick={() => onNavigate("shared-with-me")}
            />
          </section>

          {pending.length > 0 && (
            <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-primary/30 bg-primary-soft p-5">
              <div className="flex items-center gap-4">
                <Inbox size={24} aria-hidden="true" className="text-primary" />
                <div>
                  <h3 className="font-semibold text-foreground">
                    {pending.length} pending connection {pending.length === 1 ? "request" : "requests"}
                  </h3>
                  <p className="mt-1 text-sm text-muted">
                    Someone would like to connect with you.
                  </p>
                </div>
              </div>

              <button
                type="button"
                className="button-secondary"
                onClick={() => onNavigate("connections")}
              >
                Review requests
                <ArrowRight size={16} aria-hidden="true" />
              </button>
            </section>
          )}

          <div className="grid gap-6 xl:grid-cols-2">
            <section className="surface-card p-5 sm:p-6">
              <div className="mb-5 flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-xl font-bold text-foreground">
                    Your connections
                  </h3>
                  <p className="mt-1 text-sm text-muted">
                    People connected to your shared life.
                  </p>
                </div>

                <Users size={23} className="text-primary" aria-hidden="true" />
              </div>

              {data.connections.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-border p-8 text-center">
                  <Users size={32} className="mx-auto text-muted" aria-hidden="true" />
                  <p className="mt-3 font-medium text-foreground">
                    Your circle starts here
                  </p>
                  <p className="mt-2 text-sm text-muted">
                    Invite someone to begin sharing and collaborating.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {data.connections.slice(0, 6).map((connection) => {
                    const record = data.records.find(
                      (item) => item.connectionId === connection.id,
                    );

                    const name = connection.participant?.displayName
                      ?? record?.name
                      ?? "Connected account";

                    const resources = data.sharedResources.filter(
                      (item) => item.connectionId === connection.id,
                    );

                    return (
                      <article
                        key={connection.id}
                        className="flex items-center gap-4 rounded-2xl border border-border bg-surface-secondary p-4"
                      >
                        <div
                          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-primary-soft font-bold text-foreground"
                          style={record?.color ? {
                            borderLeft: `4px solid ${record.color}`,
                          } : undefined}
                        >
                          {initials(name)}
                        </div>

                        <div className="min-w-0 flex-1">
                          <p className="break-words font-semibold text-foreground">
                            {name}
                          </p>

                          <p className="mt-1 text-sm text-muted">
                            {resources.length} shared with you
                          </p>
                        </div>

                        <span className="flex items-center gap-1.5 text-xs font-medium text-primary">
                          <ShieldCheck size={15} aria-hidden="true" />
                          Connected
                        </span>
                      </article>
                    );
                  })}
                </div>
              )}

              <button
                type="button"
                className="button-secondary mt-5 w-full"
                onClick={() => onNavigate("connections")}
              >
                View all connections
                <ArrowRight size={16} aria-hidden="true" />
              </button>
            </section>

            <section className="surface-card p-5 sm:p-6">
              <div className="mb-5 flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-xl font-bold text-foreground">
                    Moments to celebrate
                  </h3>
                  <p className="mt-1 text-sm text-muted">
                    Anniversaries and important dates.
                  </p>
                </div>

                <Gift size={23} className="text-primary" aria-hidden="true" />
              </div>

              {!clock.ready ? (
                <p role="status" className="text-sm text-muted">
                  Loading your calendar…
                </p>
              ) : upcoming.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-border p-8 text-center">
                  <Gift size={32} className="mx-auto text-muted" aria-hidden="true" />
                  <p className="mt-3 font-medium text-foreground">
                    Make room for special moments
                  </p>
                  <p className="mt-2 text-sm text-muted">
                    Add birthdays, anniversaries and meaningful dates to your relationships.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {upcoming.slice(0, 5).map((event) => (
                    <article
                      key={event.id}
                      className="flex items-center gap-4 rounded-2xl border border-border bg-surface-secondary p-4"
                    >
                      <div
                        className="rounded-xl bg-primary-soft p-3 text-primary"
                        style={event.color ? {
                          borderLeft: `3px solid ${event.color}`,
                        } : undefined}
                      >
                        {event.kind === "anniversary" ? (
                          <Heart size={20} aria-hidden="true" />
                        ) : (
                          <Gift size={20} aria-hidden="true" />
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <p className="break-words font-semibold text-foreground">
                          {event.label}
                        </p>
                        <p className="mt-1 text-sm text-muted">
                          {event.relationshipName}
                          {" · "}
                          {formatOverviewDate(event.date, clock.locale)}
                        </p>
                      </div>

                      <span className="shrink-0 rounded-full bg-primary-soft px-3 py-1.5 text-xs font-semibold text-primary">
                        {formatDaysUntil(event.daysUntil)}
                      </span>
                    </article>
                  ))}
                </div>
              )}

              <button
                type="button"
                className="button-secondary mt-5 w-full"
                onClick={() => onNavigate("relationships")}
              >
                Manage important dates
                <ArrowRight size={16} aria-hidden="true" />
              </button>
            </section>
          </div>

          <OverviewInsightPanels
            overview={data}
            insights={insights.data}
            loading={insights.loading}
            error={insights.error}
            connectionId={connectionFilter}
            todayKey={clock.dateKey}
            locale={clock.locale}
            onManageSharing={() => onNavigate("sharing")}
            onExploreShared={() => onNavigate("shared-with-me")}
          />

          <OverviewActivityPanel
            userId={userId}
            overview={data}
            connectionId={connectionFilter}
            locale={clock.locale}
            timezone={clock.timezone}
          />

          <section>
            <div className="mb-4">
              <h3 className="text-xl font-bold text-foreground">
                Growing together
              </h3>
              <p className="mt-1 text-sm text-muted">
                Explore shared resources within your selected perspective.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {modules.map((module) => {
                const Icon = module.icon;

                const resources = visibleResources.filter(
                  (resource) =>
                    resource.resource.module === module.id,
                );

                const collaborative = resources.filter(
                  (resource) =>
                    resource.permissions.canCollaborate,
                ).length;

                return (
                  <article
                    key={module.id}
                    className="surface-card flex flex-col overflow-hidden p-5"
                    style={{
                      borderTop: `3px solid ${module.color}`,
                    }}
                  >
                    <div
                      className="mb-4 w-fit rounded-2xl p-3"
                      style={{
                        color: module.color,
                        backgroundColor: `${module.color}18`,
                      }}
                    >
                      <Icon size={24} aria-hidden="true" />
                    </div>

                    <h4 className="text-lg font-bold text-foreground">
                      {module.title}
                    </h4>

                    <p className="mt-1 text-sm text-muted">
                      {module.description}
                    </p>

                    <div className="my-5 flex items-baseline gap-2">
                      <span className="text-3xl font-bold tabular-nums text-foreground">
                        {resources.length}
                      </span>
                      <span className="text-sm text-muted">
                        shared
                      </span>
                    </div>

                    <p className="text-xs text-muted">
                      {collaborative} collaborative · {resources.length - collaborative} view-only
                    </p>

<div className="mt-5 flex-1 space-y-2">
                      {resources.slice(0, 3).map((resource) => (
                        <div
                          key={resource.grantId}
                          className="break-words rounded-lg bg-surface-secondary px-3 py-2 text-sm text-foreground"
                        >
                          {resource.summary.title}
                        </div>
                      ))}

                      {resources.length === 0 && (
                        <p className="text-sm text-muted">
                          Nothing shared yet.
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      className="button-secondary mt-5 w-full"
                      onClick={() => onNavigate("shared-with-me", module.id)}
                    >
                      Explore {module.title.toLowerCase()}
                      <ArrowRight size={15} aria-hidden="true" />
                    </button>
                  </article>
                );
              })}
            </div>
          </section>
        </>
      )}

      <div className="flex items-start gap-3 rounded-2xl border border-border bg-surface p-4">
        <ShieldCheck
          size={20}
          className="mt-0.5 shrink-0 text-primary"
          aria-hidden="true"
        />
        <p className="text-sm leading-relaxed text-muted">
          Your relationships are personal. Only explicitly
          shared resources are accessible to your connections.
          Your private journal and unshared information remain yours.
        </p>
      </div>
    </div>
  );
}
