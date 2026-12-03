"use client";

import {
  createContext,
  useCallback,
  useMemo,
  useRef,
  useState,
} from "react";

import type { ReactNode } from "react";

/* =========================================================
   Types
========================================================= */

export type NavigationGuardHandler =
  () => boolean | Promise<boolean>;

export type NavigationAction =
  () => void | Promise<void>;

export interface NavigationGuardContextValue {
  registerGuard: (
    id: symbol,
    handler: NavigationGuardHandler
  ) => () => void;

  requestNavigation: (
    action: NavigationAction
  ) => Promise<boolean>;

  isNavigationPending: boolean;
}

export const NavigationGuardContext =
  createContext<
    NavigationGuardContextValue | undefined
  >(undefined);

interface NavigationGuardProviderProps {
  children: ReactNode;
}

/* =========================================================
   Provider
========================================================= */

export function NavigationGuardProvider({
  children,
}: NavigationGuardProviderProps) {
  const guardsRef = useRef(
    new Map<symbol, NavigationGuardHandler>()
  );

  const pendingRef = useRef(false);

  const [
    isNavigationPending,
    setIsNavigationPending,
  ] = useState(false);

  /* -------------------------------------------------------
     Register a navigation guard
  ------------------------------------------------------- */

  const registerGuard = useCallback(
    (
      id: symbol,
      handler: NavigationGuardHandler
    ) => {
      guardsRef.current.set(id, handler);

      return () => {
        if (
          guardsRef.current.get(id) === handler
        ) {
          guardsRef.current.delete(id);
        }
      };
    },
    []
  );

  /* -------------------------------------------------------
     Request protected navigation
  ------------------------------------------------------- */

  const requestNavigation = useCallback(
    async (
      action: NavigationAction
    ): Promise<boolean> => {
      if (pendingRef.current) {
        return false;
      }

      pendingRef.current = true;

      setIsNavigationPending(true);

      try {
        const guards = Array.from(
          guardsRef.current.values()
        );

        for (const guard of guards) {
          let allowed: boolean;

          try {
            allowed = await guard();
          } catch {
            return false;
          }

          if (!allowed) {
            return false;
          }
        }

        await action();

        return true;
      } finally {
        pendingRef.current = false;

        setIsNavigationPending(false);
      }
    },
    []
  );

  /* -------------------------------------------------------
     Context value
  ------------------------------------------------------- */

  const value =
    useMemo<NavigationGuardContextValue>(
      () => ({
        registerGuard,

        requestNavigation,

        isNavigationPending,
      }),
      [
        registerGuard,
        requestNavigation,
        isNavigationPending,
      ]
    );

  return (
    <NavigationGuardContext.Provider
      value={value}
    >
      {children}
    </NavigationGuardContext.Provider>
  );
}