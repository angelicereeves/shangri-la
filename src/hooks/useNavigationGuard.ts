"use client";

import {
  useContext,
  useLayoutEffect,
  useRef,
} from "react";

import {
  NavigationGuardContext,
} from "@/providers/NavigationGuardProvider";

import type {
  NavigationGuardHandler,
} from "@/providers/NavigationGuardProvider";

/* =========================================================
   Access navigation guard context
========================================================= */

export function useNavigationGuard() {
  const context = useContext(
    NavigationGuardContext
  );

  if (!context) {
    throw new Error(
      "useNavigationGuard must be used within " +
        "a NavigationGuardProvider."
    );
  }

  return context;
}

/* =========================================================
   Register a module navigation guard
========================================================= */

export function useRegisterNavigationGuard(
  enabled: boolean,
  handler: NavigationGuardHandler
) {
  const { registerGuard } =
    useNavigationGuard();

  const idRef = useRef(
    Symbol("navigation-guard")
  );

  const handlerRef = useRef(handler);

  /* -------------------------------------------------------
     Maintain the latest handler
  ------------------------------------------------------- */

  useLayoutEffect(() => {
    handlerRef.current = handler;
  }, [handler]);

  /* -------------------------------------------------------
     Register and unregister
  ------------------------------------------------------- */

  useLayoutEffect(() => {
    if (!enabled) {
      return;
    }

    return registerGuard(
      idRef.current,
      () => handlerRef.current()
    );
  }, [enabled, registerGuard]);
}