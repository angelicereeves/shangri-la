import type {
  NotificationOperation,
  NotificationOperationMap,
  NotificationOperationResult,
} from "@/types/notifications/api";

import {
  notificationApiRequestSchema,
} from "@/lib/validation/notifications/api";

import {
  notificationResponseSchemas,
  createNotificationResponseSchema,
} from "@/lib/validation/notifications/responses";

import {
  NotificationClientError,
} from "./notificationClientError";

export interface NotificationClientIdentity {
  readonly uid: string;

  getIdToken(
    forceRefresh?: boolean,
  ): Promise<string>;
}

export interface NotificationTransportDependencies {
  readonly getCurrentUser:
    () => NotificationClientIdentity | null;

  readonly fetch:
    typeof globalThis.fetch;
}

export interface NotificationRequestOptions {
  readonly signal?: AbortSignal;
}

function assertNotAborted(
  signal?: AbortSignal,
): void {
  if (signal?.aborted) {
    throw new NotificationClientError(
      "REQUEST_ABORTED",
      "Notification request cancelled.",
    );
  }
}

export function createNotificationTransport(
  dependencies: NotificationTransportDependencies,
) {
  return async function execute<
    Operation extends NotificationOperation,
  >(
    operation: Operation,
    input: NotificationOperationMap[Operation]["input"],
    options: NotificationRequestOptions = {},
  ): Promise<NotificationOperationResult<Operation>> {
    assertNotAborted(options.signal);

    const parsedRequest =
      notificationApiRequestSchema.safeParse({
        operation,
        input,
      });

    if (!parsedRequest.success) {
      throw new NotificationClientError(
        "VALIDATION_FAILED",
        "Invalid notification request.",
      );
    }

    const user =
      dependencies.getCurrentUser();

    if (user === null) {
      throw new NotificationClientError(
        "UNAUTHENTICATED",
        "Please sign in again.",
      );
    }

    function assertCurrentAccount(): void {
      assertNotAborted(options.signal);

      if (
        dependencies.getCurrentUser()?.uid !==
        user?.uid
      ) {
        throw new NotificationClientError(
          "REQUEST_ABORTED",
          "The active account has changed.",
        );
      }
    }

    async function send(
      forceRefresh: boolean,
    ): Promise<Response> {
      assertCurrentAccount();

      let token: string;

      try {
        token = await user!.getIdToken(
          forceRefresh,
        );
      } catch {
        assertCurrentAccount();

        throw new NotificationClientError(
          "UNAUTHENTICATED",
          "Unable to authenticate your account.",
        );
      }

      assertCurrentAccount();

      try {
        return await dependencies.fetch(
          "/api/notifications",
          {
            method: "POST",

            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
            },

            body: JSON.stringify(
              parsedRequest.data,
            ),

            cache: "no-store",
            credentials: "same-origin",
            redirect: "error",
            signal: options.signal,
          },
        );
      } catch {
        assertCurrentAccount();

        throw new NotificationClientError(
          "NETWORK_ERROR",
          "Unable to connect to notifications.",
        );
      }
    }

    let response = await send(false);

    assertCurrentAccount();

    /*
     * Authentication is checked before the API
     * executes an operation, so a 401 can safely
     * receive one refreshed-token retry.
     */
    if (response.status === 401) {
      await response.body?.cancel().catch(
        () => undefined,
      );

      response = await send(true);
    }

    assertCurrentAccount();

    let raw: unknown;

    try {
      raw = await response.json();
    } catch {
      assertCurrentAccount();

      throw new NotificationClientError(
        "INVALID_RESPONSE",
        "The notification service returned an invalid response.",
        response.status,
      );
    }

    assertCurrentAccount();

    const schema =
      createNotificationResponseSchema(
        notificationResponseSchemas[operation],
      );

    const parsed =
      schema.safeParse(raw);

    if (!parsed.success) {
      throw new NotificationClientError(
        "INVALID_RESPONSE",
        "The notification service returned an invalid response.",
        response.status,
      );
    }

    if (!parsed.data.ok) {
      if (response.ok) {
        throw new NotificationClientError(
          "INVALID_RESPONSE",
          "Unexpected notification response status.",
          response.status,
        );
      }

      throw new NotificationClientError(
        parsed.data.error.code,
        parsed.data.error.message,
        response.status,
      );
    }

    if (!response.ok) {
      throw new NotificationClientError(
        "INVALID_RESPONSE",
        "Unexpected notification response status.",
        response.status,
      );
    }

    assertCurrentAccount();

    return parsed.data.data as
      NotificationOperationResult<Operation>;
  };
}

export type NotificationTransport =
  ReturnType<typeof createNotificationTransport>;
