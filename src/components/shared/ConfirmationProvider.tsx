"use client";

import {
  createContext,
  useContext,
  type ReactNode,
} from "react";

import {
  useConfirmationDialog,
  type ConfirmationRequest,
} from "@/hooks/useConfirmationDialog";

import ConfirmationDialogHost from "./ConfirmationDialogHost";

type RequestConfirmation = (
  options: ConfirmationRequest
) => Promise<boolean>;

const ConfirmationContext =
  createContext<RequestConfirmation | null>(null);

export function ConfirmationProvider({
  children,
}: {
  children: ReactNode;
}) {
  const controller = useConfirmationDialog();

  return (
    <ConfirmationContext.Provider value={controller.request}>
      {children}

      <ConfirmationDialogHost controller={controller} />
    </ConfirmationContext.Provider>
  );
}

export function useConfirmation(): RequestConfirmation {
  const request = useContext(ConfirmationContext);

  if (!request) {
    throw new Error(
      "useConfirmation must be used within a ConfirmationProvider."
    );
  }

  return request;
}
