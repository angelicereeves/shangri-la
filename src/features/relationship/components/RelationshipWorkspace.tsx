"use client";

import { useState } from "react";

import {
  Heart,
  Users,
  Share2,
  Inbox,
  ShieldCheck,
} from "lucide-react";

import { useAuth } from "@/hooks/useAuth";
import { useNavigationGuard } from "@/hooks/useNavigationGuard";
import ScrollSection from "@/components/shared/ScrollSection";

import RelationshipHeader from "./RelationshipHeader";

import RelationshipNavigation, {
  type RelationshipSection,
} from "./RelationshipNavigation";

import RelationshipRecordsWorkspace from "./RelationshipRecordsWorkspace";
import RelationshipConnectionsWorkspace from "./RelationshipConnectionsWorkspace";
import RelationshipSharingWorkspace from "./RelationshipSharingWorkspace";

import type {
  RelationshipRecordStatus,
} from "@/types/relationship/connections";

function AuthenticatedRelationshipWorkspace({
  userId,
}: {
  userId: string;
}) {
  const [section, setSection] =
    useState<RelationshipSection>("overview");

  const [status, setStatus] =
    useState<RelationshipRecordStatus>("active");

  const [createRequested, setCreateRequested] =
    useState(false);

  const {
    requestNavigation,
    isNavigationPending,
  } = useNavigationGuard();

  function openSection(next: RelationshipSection) {
    if (next === section) return;

    void requestNavigation(() => {
      setCreateRequested(false);
      setSection(next);
    });
  }

  function changeStatus(next: RelationshipRecordStatus) {
    if (next === status) return;

    void requestNavigation(() => {
      setCreateRequested(false);
      setStatus(next);
    });
  }

  function createRelationship() {
    void requestNavigation(() => {
      setStatus("active");
      setSection("relationships");
      setCreateRequested(true);
    });
  }

  const overviewCards = [
    {
      title: "Your relationships",
      description:
        "Remember important people, dates and meaningful moments.",
      icon: Heart,
      section: "relationships" as const,
    },
    {
      title: "Account connections",
      description:
        "Connect with other Shangri-La users through mutual consent.",
      icon: Users,
      section: "connections" as const,
    },
    {
      title: "Your sharing",
      description:
        "Choose which resources your connections can access.",
      icon: Share2,
      section: "sharing" as const,
    },
    {
      title: "Shared with you",
      description:
        "Explore resources that your connections have shared.",
      icon: Inbox,
      section: "shared-with-me" as const,
    },
  ];

  return (
    <div className="space-y-6">
      <RelationshipHeader
        onCreate={createRelationship}
        onConnect={() => openSection("connections")}
        disabled={isNavigationPending}
      />

      <RelationshipNavigation
        activeSection={section}
        onChange={openSection}
        disabled={isNavigationPending}
      />

      <ScrollSection
        trigger={section}
        scrollOnMount={false}
        label="Relationship workspace content"
        className="space-y-6"
      >
        {section === "overview" && (
          <>
            <div>
              <h2 className="section-heading">
                Grow together
              </h2>

              <p className="muted-text mt-2">
                A space for your relationships and shared journeys.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {overviewCards.map(
                ({ title, description, icon: Icon, section }) => (
                  <button
                    key={section}
                    type="button"
                    className="surface-card flex flex-col items-start gap-4 p-5 text-left transition-colors hover:border-primary"
                    onClick={() => openSection(section)}
                  >
                    <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary-soft">
                      <Icon size={23} aria-hidden="true" />
                    </div>

                    <h3 className="font-heading text-xl">
                      {title}
                    </h3>

                    <p className="muted-text">
                      {description}
                    </p>
                  </button>
                ),
              )}
            </div>

            <div className="surface-card flex items-start gap-4 p-6">
              <ShieldCheck
                size={28}
                className="shrink-0 text-success"
                aria-hidden="true"
              />

              <div>
                <h3 className="font-heading text-xl">
                  Your privacy comes first
                </h3>

                <p className="muted-text mt-2">
                  Connecting with someone does not automatically
                  share your personal data. You decide which
                  resources to share and what permissions to grant.
                  Your journal remains private.
                </p>
              </div>
            </div>
          </>
        )}

        {section === "relationships" && (
          <>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className={status === "active"
                  ? "button-primary"
                  : "button-secondary"}
                disabled={isNavigationPending}
                onClick={() => changeStatus("active")}
                aria-pressed={status === "active"}
              >
                Active
              </button>

              <button
                type="button"
                className={status === "archived"
                  ? "button-primary"
                  : "button-secondary"}
                disabled={isNavigationPending}
                onClick={() => changeStatus("archived")}
                aria-pressed={status === "archived"}
              >
                Archived
              </button>
            </div>

            <RelationshipRecordsWorkspace
              key={status}
              userId={userId}
              status={status}
              createRequested={createRequested}
              onCreateRequestHandled={() =>
                setCreateRequested(false)
              }
            />
          </>
        )}

        {section === "connections" && (
          <RelationshipConnectionsWorkspace userId={userId} />
        )}

        {section === "sharing" && (
          <RelationshipSharingWorkspace userId={userId} />
        )}

        {section === "shared-with-me" && (
            <div className="surface-card space-y-3 p-8">
              <h2 className="section-heading">
                Shared with you
              </h2>

              <p className="muted-text">
                This workspace is being implemented.
              </p>
            </div>
          )}
      </ScrollSection>
    </div>
  );
}

export default function RelationshipWorkspace() {
  const { user, loading } = useAuth();

  if (loading || !user) {
    return (
      <div
        role="status"
        className="surface-card p-8 text-center text-muted"
      >
        Loading your relationship workspace...
      </div>
    );
  }

  return (
    <AuthenticatedRelationshipWorkspace
      key={user.uid}
      userId={user.uid}
    />
  );
}
