"use client";

import {
  useEffect,
  type ReactNode,
} from "react";

import { useRouter } from "next/navigation";

import { useAuth } from "@/hooks/useAuth";

import LoadingScreen from "@/components/shared/LoadingScreen";

interface OnboardingRouteProps {
  children: ReactNode;
}

export default function OnboardingRoute({
  children,
}: OnboardingRouteProps) {
  const router = useRouter();

  const {
    loading,
    isAuthenticated,
    isOnboarded,
    profile,
    preferences,
  } = useAuth();

  useEffect(() => {
    if (loading) {
      return;
    }

    if (!isAuthenticated) {
      router.replace("/login");
      return;
    }

    if (isOnboarded) {
      router.replace("/dashboard");
    }
  }, [
    loading,
    isAuthenticated,
    isOnboarded,
    router,
  ]);

  if (loading) {
    return (
      <LoadingScreen
        message="Preparing your sanctuary..."
      />
    );
  }

  if (!isAuthenticated) {
    return (
      <LoadingScreen
        message="Returning to sign in..."
      />
    );
  }

  if (isOnboarded) {
    return (
      <LoadingScreen
        message="Entering your sanctuary..."
      />
    );
  }

  if (!profile || !preferences) {
    return (
      <LoadingScreen
        message="Loading your preferences..."
      />
    );
  }

  return (
    <OnboardingSession key={profile.uid}>
      {children}
    </OnboardingSession>
  );
}

function OnboardingSession({
  children,
}: {
  children: ReactNode;
}) {
  return <>{children}</>;
}