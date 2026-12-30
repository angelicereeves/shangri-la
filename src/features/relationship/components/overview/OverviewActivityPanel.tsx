"use client";

import {
  Activity,
  Clock3,
  Users,
} from "lucide-react";

import { useNotifications } from "@/hooks/useNotifications";

import type { OverviewData } from "./overviewData";
import {
  isOverviewParticipant,
} from "./overviewParticipants";

interface Props {
  userId: string;
  overview: OverviewData;
  connectionId: string;
  locale?: string;
  timezone?: string;
}

export default function OverviewActivityPanel({
  userId,
  overview,
  connectionId,
  locale,
  timezone,
}: Props) {
  const notifications = useNotifications();

  const connections = new Map(
    overview.connections.map((item) => [item.id, item]),
  );

  const items = notifications.state.accountId === userId
    ? notifications.state.items
        .filter(
          (item) =>
            item.type === "collaboration.resource.changed" &&
            item.recipientUserId === userId &&
            isOverviewParticipant(
              overview.connections,
              item.connectionId,
              item.actorUserId,
            ) &&
            (!connectionId ||
              item.connectionId === connectionId),
        )
        .sort(
          (left, right) =>
            right.createdAt.localeCompare(left.createdAt),
        )
        .slice(0, 6)
    : [];

  const formatter = new Intl.DateTimeFormat(locale, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: timezone,
  });

  return (
    <section className="surface-card p-5 sm:p-6">
      <div className="mb-6 flex items-center gap-3">
        <div className="rounded-2xl bg-primary-soft p-3 text-primary">
          <Activity size={24} aria-hidden="true" />
        </div>

        <div>
          <h3 className="text-xl font-bold text-foreground">
            Recent collaboration
          </h3>

          <p className="mt-1 text-sm text-muted">
            Recent changes others have made to your shared resources.
          </p>
        </div>
      </div>

      {notifications.state.accountId !== userId ||
      notifications.state.status === "loading" ? (
        <p role="status" className="text-sm text-muted">
          Loading recent collaboration…
        </p>
      ) : notifications.state.status === "error" ? (
        <p role="alert" className="text-sm text-muted">
          Recent collaboration is currently unavailable.
        </p>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border p-6">
          <Users
            size={24}
            className="mb-3 text-muted"
            aria-hidden="true"
          />

          <p className="font-semibold text-foreground">
            No recent collaboration
          </p>

          <p className="mt-2 text-sm text-muted">
            Changes made by your connections to collaborative
            resources will appear here when available.
          </p>
        </div>
      ) : (
        <ol className="space-y-4">
          {items.map((item) => {
            if (
              item.type !== "collaboration.resource.changed"
            ) return null;

            const connection = connections.get(
              item.connectionId,
            );

            const name =
              connection?.participant?.displayName ||
              "Connected participant";

            return (
              <li
                key={item.id}
                className="relative flex gap-4"
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
                  <Activity size={18} aria-hidden="true" />
                </div>

                <article className="min-w-0 flex-1 rounded-2xl border border-border bg-surface-secondary p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-semibold text-foreground">
                      {name}
                    </p>

                    <span className="flex items-center gap-1.5 text-xs text-muted">
                      <Clock3 size={13} aria-hidden="true" />
                      <time dateTime={item.createdAt}>
                        {formatter.format(new Date(item.createdAt))}
                      </time>
                    </span>
                  </div>

                  <p className="mt-2 break-words text-sm font-medium text-foreground">
                    {item.change.resourceTitle}
                  </p>

                  <p className="mt-1 break-words text-sm text-muted">
                    {item.change.actionLabel}
                  </p>

                  <span className="mt-3 inline-flex rounded-full bg-primary-soft px-2.5 py-1 text-xs font-medium capitalize text-primary">
                    {item.resource.module}
                  </span>
                </article>
              </li>
            );
          })}
        </ol>
      )}

      <p className="mt-5 text-xs text-muted">
        Based on available collaboration notifications.
        This is not a complete activity history.
      </p>
    </section>
  );
}
