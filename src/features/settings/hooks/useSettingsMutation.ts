"use client";

import { useToast } from "@/components/shared/ToastProvider";

import {
  useRef,
  useState,
} from "react";

import { useAuth } from "@/hooks/useAuth";

import { auth } from "@/lib/firebase/client";

import {
  getAuthErrorMessage,
} from "@/lib/firebase/authErrors";

interface MutationOptions {
  successMessage?: string;
  errorMessage?: string;
}

export function useSettingsMutation() {
  const { notify } = useToast();
  const { user } = useAuth();

  const activeOperation = useRef(false);

  const [saving, setSaving] = useState(false);

  const [error, setError] =
    useState<string | null>(null);

  const [success, setSuccess] =
    useState<string | null>(null);

  function clearFeedback() {
    setError(null);
    setSuccess(null);
  }

  async function run(
    operation: (uid: string) => Promise<void>,
    options: MutationOptions = {}
  ): Promise<boolean> {
    if (activeOperation.current) {
      return false;
    }

    const currentUser = auth.currentUser;

    clearFeedback();

    if (
      !user ||
      !currentUser ||
      currentUser.uid !== user.uid
    ) {
      setError(
        "Your session is unavailable. Please sign in again."
      );

      return false;
    }

    activeOperation.current = true;
    setSaving(true);

    try {
      await operation(currentUser.uid);

      if (auth.currentUser !== currentUser) {
        return false;
      }

      notify({
        title:
          options.successMessage ??
          "Your changes have been saved.",
        tone: "success",
      });

      return true;
    } catch (cause) {
      if (auth.currentUser === currentUser) {
        setError(
          options.errorMessage ??
            getAuthErrorMessage(cause)
        );
      }

      return false;
    } finally {
      activeOperation.current = false;
      setSaving(false);
    }
  }

  return {
    saving,
    error,
    success,
    run,
    clearFeedback,
  };
}
