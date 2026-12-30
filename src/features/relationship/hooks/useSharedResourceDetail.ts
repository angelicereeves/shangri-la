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
  key: string;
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

  const key = JSON.stringify([
    userId,
    grantId,
    revision,
  ]);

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
          key,
          resource,
          error: null,
          accessLost: false,
        });
      } catch (error) {
        if (controller.signal.aborted) return;

        const accessLost =
          error instanceof RelationshipClientError &&
          isRelationshipAccessError(error);

        setState({
          key,
          resource: null,
          error: accessLost
            ? "This resource is no longer available to your account."
            : error instanceof RelationshipClientError
              ? error.message
              : "Unable to load this shared resource.",
          accessLost,
        });
      }
    }

    void load();

    return () => controller.abort();
  }, [userId, grantId, key]);

  const current =
    grantId && state?.key === key ? state : null;

  return {
    resource: current?.resource ?? null,
    loading: Boolean(grantId && !current),
    error: current?.error ?? null,
    accessLost: current?.accessLost ?? false,
  };
}
