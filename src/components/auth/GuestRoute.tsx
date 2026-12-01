"use client";

import { useEffect } from "react";

import type { ReactNode } from "react";

import { useRouter } from "next/navigation";

import { useAuth } from "@/hooks/useAuth";

import LoadingScreen from "@/components/shared/LoadingScreen";

interface GuestRouteProps {
  children: ReactNode;
}

export default function GuestRoute({
  children,
}: GuestRouteProps) {
  const router = useRouter();

  const {
    initializing,
    loading,
    isAuthenticated,
    isOnboarded,
  } = useAuth();

  useEffect(() => {
    if (
      initializing ||
      loading ||
      !isAuthenticated
    ) {
      return;
    }

    router.replace(
      isOnboarded
        ? "/dashboard"
        : "/onboarding"
    );
  }, [
    initializing,
    loading,
    isAuthenticated,
    isOnboarded,
    router,
  ]);

  if (initializing) {
    return (
      <LoadingScreen
        message="Preparing your sanctuary..."
      />
    );
  }

  if (isAuthenticated) {
    return (
      <LoadingScreen
        message="Welcome to your sanctuary..."
      />
    );
  }

  return <>{children}</>;
}