"use client";

import {
  useEffect,
  useState,
  useCallback,
} from "react";

import {
  executeRelationshipRequest,
} from "../client/relationshipService";

import {
  RelationshipClientError,
} from "../client/relationshipClientError";

import type {
  RelationshipOperationResult,
} from "../client/relationshipResponseRegistry";

import type {
  RelationshipRecordStatus,
} from "@/types/relationship/connections";

type RecordPage =
  RelationshipOperationResult<"record.list">;

interface QueryState {
  key: string;
  data: RecordPage | null;
  error: string | null;
}

export function useRelationshipRecords(
  userId: string,
  status: RelationshipRecordStatus,
) {
  const [revision, setRevision] = useState(0);
  const [cursor, setCursor] = useState<string>();
  const [history, setHistory] =
    useState<(string | undefined)[]>([]);

  const [state, setState] =
    useState<QueryState | null>(null);

  const requestKey = JSON.stringify([
    userId,
    status,
    cursor,
    revision,
  ]);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const result = await executeRelationshipRequest(
          {
            operation: "record.list",
            input: {
              status,
              limit: 25,
              ...(cursor ? { afterId: cursor } : {}),
            },
          },
          {
            expectedUserId: userId,
            signal: controller.signal,
          },
        );

        if (!controller.signal.aborted) {
          setState({
            key: requestKey,
            data: result,
            error: null,
          });
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setState({
            key: requestKey,
            data: null,
            error:
              error instanceof RelationshipClientError
                ? error.message
                : "Unable to load relationships.",
          });
        }
      }
    }

    void load();

    return () => controller.abort();
  }, [userId, status, cursor, requestKey]);

  const current =
    state?.key === requestKey ? state : null;

  const refresh = useCallback(() => {
    setCursor(undefined);
    setHistory([]);
    setRevision((value) => value + 1);
  }, []);

  function nextPage() {
    const nextCursor = current?.data?.nextCursor;

    if (!nextCursor) return;

    setHistory((previous) => [...previous, cursor]);
    setCursor(nextCursor);
  }

  function previousPage() {
    if (history.length === 0) return;

    setCursor(history[history.length - 1]);
    setHistory((previous) => previous.slice(0, -1));
  }

  return {
    records: current?.data?.records ?? [],
    loading: current === null,
    error: current?.error ?? null,
    hasNextPage: Boolean(current?.data?.nextCursor),
    hasPreviousPage: history.length > 0,
    page: history.length + 1,
    refresh,
    nextPage,
    previousPage,
  };
}
