"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

export function useToastTimer(
  durationMs: number,
  onExpire: () => void,
) {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);

  const remainingRef = useRef(durationMs);
  const onExpireRef = useRef(onExpire);

  useLayoutEffect(() => {
    onExpireRef.current = onExpire;
  }, [onExpire]);

  useEffect(() => {
    remainingRef.current = durationMs;
  }, [durationMs]);

  const paused = hovered || focused;

  useEffect(() => {
    if (durationMs <= 0 || paused) {
      return;
    }

    const startedAt = performance.now();

    const timeout = window.setTimeout(() => {
      remainingRef.current = 0;
      onExpireRef.current();
    }, remainingRef.current);

    return () => {
      window.clearTimeout(timeout);

      const elapsed =
        performance.now() - startedAt;

      remainingRef.current = Math.max(
        0,
        remainingRef.current - elapsed,
      );
    };
  }, [durationMs, paused]);

  return {
    paused,
    setHovered,
    setFocused,
  };
}
