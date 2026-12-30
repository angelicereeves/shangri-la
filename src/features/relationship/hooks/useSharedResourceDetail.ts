"use client";

import { useEffect, useState } from "react";

import {
  executeRelationshipRequest,
} from "../client/relationshipService";

import {
  RelationshipClientError,
  isRelationshipAccessError,
} from "../client/relationshipClientError";

import type {
  SharedResourceViewResponse,
} from "@/lib/validation/relationship/sharedResourceResponses";

interface DetailState {
  identity: string;
  revision: number;
  resource: SharedResourceViewResponse | null;
  error: string | null;
  accessLost: boolean;
}

export function useSharedResourceDetail(
  userId: string,
  grantId: string | null,
  revision: number,
) {
  const [state, setState] =
    useState<DetailState | null>(null);

  const identity = JSON.stringify([
    userId,
    grantId,
  ]);

  if (state !== null && state.identity !== identity) {
    setState(null);
  }

  useEffect(() => {
    if (!grantId) return;

    const controller = new AbortController();

    async function load() {
      try {
        const resource = await executeRelationshipRequest(
          {
            operation: "sharedResource.get",
            input: {
              grantId: grantId!,
            },
          },
          {
            expectedUserId: userId,
            signal: controller.signal,
          },
        );

        if (controller.signal.aborted) return;

        setState({
          identity,
          revision,
          resource,
          error: null,
          accessLost: false,
        });
      } catch (error) {
        if (controller.signal.aborted) return;

        const accessLost =
          error instanceof RelationshipClientError &&
          isRelationshipAccessError(error);

        const message = accessLost
          ? "This resource is no longer available to your account."
          : error instanceof RelationshipClientError
            ? error.message
            : "Unable to load this shared resource.";

        setState((previous) => ({
          identity,
          revision,
          resource:
            !accessLost &&
            previous?.identity === identity
              ? previous.resource
              : null,
          error: message,
          accessLost,
        }));
      }
    }

    void load();

    return () => controller.abort();
  }, [userId, grantId, identity, revision]);

  const current =
    grantId && state?.identity === identity
      ? state
      : null;

  const pending =
    Boolean(grantId) &&
    (
      !current ||
      current.revision !== revision
    );

  const resource = current?.resource ?? null;

  return {
    resource,
    loading: pending && resource === null,
    refreshing: pending && resource !== null,
    refreshFailed:
      !pending &&
      resource !== null &&
      current?.error != null,
    error: pending
      ? null
      : current?.error ?? null,
    accessLost: current?.accessLost ?? false,
  };
}
