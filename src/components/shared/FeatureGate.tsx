"use client";

import type {
  ReactNode,
} from "react";

import Link from "next/link";

import {
  LayoutGrid,
  ArrowLeft,
  Settings,
} from "lucide-react";

import {
  useAuth,
} from "@/hooks/useAuth";

import {
  features,
} from "@/config/features";

import {
  ROUTES,
} from "@/config/routes";

import type {
  FeatureId,
} from "@/types/features";

import LoadingScreen from "./LoadingScreen";

interface FeatureGateProps {
  feature: FeatureId;

  children: ReactNode;
}

export default function FeatureGate({
  feature,
  children,
}: FeatureGateProps) {
  const {
    preferences,
    loading,
  } = useAuth();

  if (loading || !preferences) {
    return (
      <LoadingScreen
        message="Preparing your sanctuary..."
      />
    );
  }

  if (preferences.features[feature]) {
    return <>{children}</>;
  }

  const featureDefinition = features.find(
    (item) => item.id === feature
  );

  return (
    <div className="flex min-h-[60vh] items-center justify-center px-5 py-12">
      <div className="surface-card w-full max-w-lg p-8 text-center sm:p-10">

        <div className="mx-auto flex size-20 items-center justify-center rounded-3xl bg-primary-light text-primary">
          <LayoutGrid
            size={34}
            strokeWidth={1.7}
          />
        </div>

        <p className="eyebrow mt-7">
          Your experience
        </p>

        <h1 className="mt-3 text-3xl">
          This feature is turned off.
        </h1>

        <p className="mt-4 text-sm leading-7 text-muted">
          {featureDefinition?.name ??
            "This feature"}{" "}
          is currently disabled in your
          personalized sanctuary.
        </p>

        <p className="mt-3 text-sm leading-7 text-muted">
          Disabling a feature does not delete
          your information. You can enable it
          again whenever you need it.
        </p>

        <div className="mt-8 flex flex-col gap-3">

          <Link
            href={ROUTES.DASHBOARD}
            className="button-primary w-full"
          >
            <ArrowLeft size={17} />

            Return to Today
          </Link>

          <Link
            href={ROUTES.SETTINGS.ROOT}
            className="button-secondary w-full"
          >
            <Settings size={17} />

            Settings
          </Link>

        </div>
      </div>
    </div>
  );
}