"use client";

import {
  createContext,
  useCallback,
  useContext,
  useState,
  type ReactNode,
} from "react";

import {
  useGrowthMutation,
} from "../hooks/useGrowthMutation";

import {
  useGrowthNavigationProtection,
} from "../hooks/useGrowthNavigationProtection";

type GrowthMutationContextValue =
  ReturnType<typeof useGrowthMutation> & {
    refreshRevision: number;
    refreshAll: () => void;
  };

const GrowthMutationContext =
  createContext<GrowthMutationContextValue | null>(
    null,
  );

export function GrowthMutationProvider({
  userId,
  children,
}: {
  userId: string;
  children: ReactNode;
}) {
  const [refreshRevision, setRefreshRevision] =
    useState(0);

  const refreshAll = useCallback(() => {
    setRefreshRevision(
      (previous) => previous + 1,
    );
  }, []);

  const mutation = useGrowthMutation(
    userId,
    refreshAll,
  );

  useGrowthNavigationProtection({
    dirty: false,
    saving: mutation.isSaving,
    hasPendingRetry: mutation.hasPendingRetry,
    hasUnresolvedOperation:
      mutation.hasUnresolvedOperation,
  });

  return (
    <GrowthMutationContext.Provider
      value={{
        ...mutation,
        refreshRevision,
        refreshAll,
      }}
    >
      {children}
    </GrowthMutationContext.Provider>
  );
}

export function useGrowthMutationContext() {
  const context = useContext(
    GrowthMutationContext,
  );

  if (!context) {
    throw new Error(
      "Growth mutation context requires a GrowthMutationProvider.",
    );
  }

  return context;
}
