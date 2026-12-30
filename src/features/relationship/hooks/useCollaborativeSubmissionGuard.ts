"use client";

import {
  useCallback,
  useLayoutEffect,
  useRef,
} from "react";

export function useCollaborativeSubmissionGuard(
  eligible: boolean,
  fingerprint: string,
) {
  const current = useRef({
    mounted: false,
    eligible,
    fingerprint,
  });

  useLayoutEffect(() => {
    current.current = {
      mounted: true,
      eligible,
      fingerprint,
    };

    return () => {
      current.current.mounted = false;
    };
  }, [eligible, fingerprint]);

  const validate = useCallback(
    (expectedFingerprint: string): boolean => {
      const state = current.current;

      return (
        state.mounted &&
        state.eligible &&
        state.fingerprint === expectedFingerprint
      );
    },
    [],
  );

  return validate;
}
