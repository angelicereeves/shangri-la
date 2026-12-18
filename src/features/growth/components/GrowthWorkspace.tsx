"use client";

import ScrollSection from "@/components/shared/ScrollSection";

import { Fragment } from "react";

import { useAuth } from "@/hooks/useAuth";

import FeatureGate from "@/components/shared/FeatureGate";
import LoadingScreen from "@/components/shared/LoadingScreen";

import { useGrowthWorkspace } from "../hooks/useGrowthWorkspace";

import GrowthHeader from "./GrowthHeader";
import GrowthNavigation, {
  GROWTH_NAVIGATION,
  type GrowthView,
} from "./GrowthNavigation";
import GrowthOverview from "./GrowthOverview";
import GrowthMutationBanner from "./GrowthMutationBanner";
import {
  GrowthMutationProvider,
} from "../providers/GrowthMutationProvider";
import OrganizationWorkspace from "./organization/OrganizationWorkspace";
import SkillsWorkspace from "./skills/SkillsWorkspace";
import LearningWorkspace from "./learning/LearningWorkspace";
import PracticeWorkspace from "./practice/PracticeWorkspace";
import PathsWorkspace from "./paths/PathsWorkspace";
import PersonalWorkspace from "./personal/PersonalWorkspace";
import CareerWorkspace from "./career/CareerWorkspace";

function GrowthSectionPlaceholder({
  view,
}: {
  view: Exclude<GrowthView, "overview">;
}) {
  const section = GROWTH_NAVIGATION.find(
    (item) => item.id === view,
  );

  if (!section) {
    return null;
  }

  const Icon = section.icon;

  return (
    <section className="rounded-3xl border border-border bg-surface p-8 text-center sm:p-12">
      <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10 text-primary">
        <Icon className="h-8 w-8" aria-hidden="true" />
      </div>

      <h2 className="text-xl font-semibold">
        {section.label}
      </h2>

      <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-muted">
        {section.description}
      </p>

      <p className="mt-5 text-xs font-medium text-muted">
        Workspace under development
      </p>
    </section>
  );
}

function AuthenticatedGrowthWorkspace() {
  const { activeView, navigate } = useGrowthWorkspace();

  return (
    <div className="min-w-0 space-y-6">
      <GrowthHeader />

      <GrowthNavigation
        activeView={activeView}
        onChange={navigate}
      />

      <GrowthMutationBanner />

      <ScrollSection trigger={activeView} scrollOnMount={false}>
        {activeView === "overview" ? (
          <GrowthOverview onNavigate={navigate} />
        ) : activeView === "skills" ? (
            <SkillsWorkspace />
          ) : activeView === "learning" ? (
            <LearningWorkspace />
          ) : activeView === "practice" ? (
            <PracticeWorkspace />
          ) : activeView === "paths" ? (
          <PathsWorkspace />
        ) : activeView === "personal" ? (
          <PersonalWorkspace />
        ) : activeView === "career" ? (
          <CareerWorkspace />
        ) : activeView === "organization" ? (
            <OrganizationWorkspace />
          ) : (
            <GrowthSectionPlaceholder view={activeView} />
        )}
      </ScrollSection>
    </div>
  );
}

export default function GrowthWorkspace() {
  const { user } = useAuth();

  if (!user) {
    return <LoadingScreen />;
  }

  return (
    <FeatureGate feature="growth">
      <Fragment key={user.uid}>
        <GrowthMutationProvider
          userId={user.uid}
        >
          <AuthenticatedGrowthWorkspace />
        </GrowthMutationProvider>
      </Fragment>
    </FeatureGate>
  );
}
