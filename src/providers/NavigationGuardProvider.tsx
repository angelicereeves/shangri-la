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

export type NavigationSafetyCheck = () => boolean;

interface RegisteredNavigationGuard {
  handler: NavigationGuardHandler;
  safetyCheck?: NavigationSafetyCheck;
}

export interface NavigationGuardContextValue {
  registerGuard: (
    id: symbol,
    handler: NavigationGuardHandler,
    safetyCheck?: NavigationSafetyCheck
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
    new Map<symbol, RegisteredNavigationGuard>()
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
      handler: NavigationGuardHandler,
      safetyCheck?: NavigationSafetyCheck
    ) => {
      const registration = {
        handler,
        safetyCheck,
      };

      guardsRef.current.set(id, registration);

      return () => {
        if (
          guardsRef.current.get(id) === registration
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
          guardsRef.current.entries()
        );

        for (const [, guard] of guards) {
          let allowed: boolean;

          try {
            allowed = await guard.handler();
          } catch {
            return false;
          }

          if (!allowed) {
            return false;
          }
        }

        // A newly registered or replaced guard has not
        // participated in this navigation request.
        // Require a fresh request rather than bypass it.
        if (guardsRef.current.size !== guards.length) {
          return false;
        }

        for (const [id, registration] of guards) {
          if (guardsRef.current.get(id) !== registration) {
            return false;
          }

          try {
            if (
              registration.safetyCheck &&
              !registration.safetyCheck()
            ) {
              return false;
            }
          } catch {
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