import { reload } from "firebase/auth";

import { z } from "zod";

import { auth } from "@/lib/firebase/client";

import { emailSchema } from "@/lib/validation/user";

const synchronizationResponseSchema = z.object({
  success: z.literal(true),

  data: z.object({
    email: emailSchema.max(320),
    emailVerified: z.boolean(),
    changed: z.boolean(),
  }),
});

const synchronizationErrorSchema = z.object({
  success: z.literal(false),

  error: z.object({
    code: z.string(),
    message: z.string(),
  }),
});

export type AccountEmailSynchronizationResult =
  z.infer<typeof synchronizationResponseSchema>["data"];

export class AccountEmailApiError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly status: number
  ) {
    super(message);

    this.name = "AccountEmailApiError";
  }
}

export async function synchronizeAccountEmailViaApi(
  expectedUid: string
): Promise<AccountEmailSynchronizationResult> {
  const user = auth.currentUser;

  if (!user || user.uid !== expectedUid) {
    throw new AccountEmailApiError(
      "An authenticated session is required.",
      "UNAUTHENTICATED",
      401
    );
  }

  const assertCurrentSession = () => {
    if (auth.currentUser !== user) {
      throw new AccountEmailApiError(
        "Your authentication session has changed.",
        "SESSION_CHANGED",
        401
      );
    }
  };

  await reload(user);

  assertCurrentSession();

  const token = await user.getIdToken(true);

  assertCurrentSession();

  const response = await fetch(
    "/api/account/email/synchronize",
    {
      method: "POST",

      headers: {
        Authorization: `Bearer ${token}`,
      },

      cache: "no-store",
    }
  );

  assertCurrentSession();

  let body: unknown;

  try {
    body = await response.json();
  } catch {
    throw new AccountEmailApiError(
      "The server returned an invalid response.",
      "INVALID_RESPONSE",
      response.status
    );
  }

  assertCurrentSession();

  if (!response.ok) {
    const result =
      synchronizationErrorSchema.safeParse(body);

    throw new AccountEmailApiError(
      result.success
        ? result.data.error.message
        : "Email synchronization could not be completed.",
      result.success
        ? result.data.error.code
        : "REQUEST_FAILED",
      response.status
    );
  }

  const result =
    synchronizationResponseSchema.safeParse(body);

  if (!result.success) {
    throw new AccountEmailApiError(
      "The server returned an invalid response.",
      "INVALID_RESPONSE",
      response.status
    );
  }

  return result.data.data;
}
