"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

import {
  useGrowthMutation,
} from "../hooks/useGrowthMutation";

import {
  useToast,
} from "@/components/shared/ToastProvider";

import {
  getGrowthMutationSuccessMessage,
} from "../shared/mutationSuccess";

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

  const { notify } = useToast();

  const lastNotification = useRef<{
    userId: string;
    operationId: string;
  } | null>(null);

  const {
    completedOperationId,
    completedOperationType,
  } = mutation;

  useEffect(() => {
    if (
      completedOperationId === null ||
      completedOperationType === null
    ) {
      return;
    }

    if (
      lastNotification.current?.userId === userId &&
      lastNotification.current.operationId ===
        completedOperationId
    ) {
      return;
    }

    lastNotification.current = {
      userId,
      operationId: completedOperationId,
    };

    notify({
      title: getGrowthMutationSuccessMessage(
        completedOperationType,
      ),
      tone: "success",
      dedupeKey: `growth:${userId}:${completedOperationId}`,
    });
  }, [
    userId,
    completedOperationId,
    completedOperationType,
    notify,
  ]);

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
