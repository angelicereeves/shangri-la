"use client";

import {
  useCallback,
  useEffect,
  useState,
} from "react";

import {
  RelationshipClientError,
} from "../client/relationshipClientError";

interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

interface PageState<T> {
  key: string;
  data: Page<T> | null;
  error: string | null;
}

export function useRelationshipPage<T>(
  scope: string,
  revision: number,
  loader: (
    cursor: string | undefined,
    signal: AbortSignal,
  ) => Promise<Page<T>>,
) {
  const [pagination, setPagination] = useState<{
    scope: string;
    revision: number;
    cursors: (string | undefined)[];
  }>({
    scope,
    revision,
    cursors: [undefined],
  });

  const [attempt, setAttempt] = useState(0);

  const [state, setState] =
    useState<PageState<T> | null>(null);

  const cursors =
    pagination.scope === scope &&
    pagination.revision === revision
      ? pagination.cursors
      : [undefined];

  const cursor = cursors[cursors.length - 1];

  const key = JSON.stringify([
    scope,
    revision,
    cursor,
    attempt,
  ]);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const data = await loader(
          cursor,
          controller.signal,
        );

        if (!controller.signal.aborted) {
          setState({
            key,
            data,
            error: null,
          });
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setState({
            key,
            data: null,
            error:
              error instanceof RelationshipClientError
                ? error.message
                : "Unable to load this information.",
          });
        }
      }
    }

    void load();

    return () => controller.abort();
  }, [key, cursor, loader]);

  const current = state?.key === key ? state : null;

  const refresh = useCallback(() => {
    setAttempt((value) => value + 1);
  }, []);

  function nextPage() {
    const next = current?.data?.nextCursor;

    if (!next || cursors.includes(next)) return;

    setPagination({
      scope,
      revision,
      cursors: [...cursors, next],
    });
    setAttempt((value) => value + 1);
  }

  function previousPage() {
    if (cursors.length < 2) return;

    setPagination({
      scope,
      revision,
      cursors: cursors.slice(0, -1),
    });
    setAttempt((value) => value + 1);
  }

  return {
    items: current?.data?.items ?? [],
    loading: current === null,
    error: current?.error ?? null,
    page: cursors.length,
    hasNextPage: Boolean(current?.data?.nextCursor),
    hasPreviousPage: cursors.length > 1,
    nextPage,
    previousPage,
    refresh,
  };
}
