"use client";

import { useEffect } from "react";

import type { ReactNode } from "react";

import { useRouter } from "next/navigation";

import { useAuth } from "@/hooks/useAuth";

import LoadingScreen from "@/components/shared/LoadingScreen";

interface ProtectedRouteProps {
  children: ReactNode;
  requireOnboarding?: boolean;
}

export default function ProtectedRoute({
  children,
  requireOnboarding = true,
}: ProtectedRouteProps) {
  const router = useRouter();

  const {
    loading,
    error,
    isAuthenticated,
    isOnboarded,
    profile,
    preferences,
    logout,
  } = useAuth();

  useEffect(() => {
    if (loading || error) {
      return;
    }

    if (!isAuthenticated) {
      router.replace("/login");

      return;
    }

    if (
      requireOnboarding &&
      !isOnboarded
    ) {
      router.replace("/onboarding");
    }
  }, [
    loading,
    error,
    isAuthenticated,
    isOnboarded,
    requireOnboarding,
    router,
  ]);

  if (loading) {
    return <LoadingScreen />;
  }

  if (
    error ||
    (
      isAuthenticated &&
      (!profile || !preferences)
    )
  ) {
    return (
      <main className="paradise-background flex min-h-dvh items-center justify-center p-6">
        <div className="surface-card w-full max-w-md p-8 text-center">
          <h1 className="text-2xl">
            Unable to load your sanctuary
          </h1>

          <p
            role="alert"
            className="mt-4 text-sm text-muted"
          >
            {error ??
              "Your account information could not be loaded."}
          </p>

          <button
            type="button"
            onClick={() =>
              window.location.reload()
            }
            className="button-primary mt-6 w-full"
          >
            Try again
          </button>

          <button
            type="button"
            onClick={async () => {
              try {
                await logout();
                router.replace("/login");
              } catch {
                // Authentication errors are
                // displayed by the provider.
              }
            }}
            className="button-secondary mt-3 w-full"
          >
            Return to login
          </button>
        </div>
      </main>
    );
  }

  if (!isAuthenticated) {
    return (
      <LoadingScreen message="Redirecting to sign in..." />
    );
  }

  if (
    requireOnboarding &&
    !isOnboarded
  ) {
    return (
      <LoadingScreen message="Preparing your onboarding..." />
    );
  }

  return <>{children}</>;
}