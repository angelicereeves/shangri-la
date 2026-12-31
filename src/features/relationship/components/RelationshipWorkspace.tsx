"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";

import RelationshipOverview from "./overview/RelationshipOverview";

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
import RelationshipSharedWorkspace from "./RelationshipSharedWorkspace";

import type {
  RelationshipRecordStatus,
} from "@/types/relationship/connections";

function AuthenticatedRelationshipWorkspace({
  userId,
}: {
  userId: string;
}) {
  const searchParams = useSearchParams();

  const [section, setSection] =
    useState<RelationshipSection>("overview");

  const [status, setStatus] =
    useState<RelationshipRecordStatus>("active");

  const [createRequested, setCreateRequested] =
    useState(false);

  useEffect(() => {
    const requested = searchParams.get("section");
    const validSections: readonly RelationshipSection[] = [
      "overview",
      "relationships",
      "connections",
      "sharing",
      "shared-with-me",
    ];

    if (!requested || !validSections.includes(requested as RelationshipSection)) {
      return;
    }

    const timer = window.setTimeout(() => {
      setSection(requested as RelationshipSection);
      setCreateRequested(false);
    }, 0);

    return () => window.clearTimeout(timer);
  }, [searchParams]);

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
          <RelationshipOverview
            userId={userId}
            onNavigate={openSection}
          />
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
          <RelationshipSharedWorkspace userId={userId} />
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
