import "server-only";

import { getFirebaseAdminAuth } from "./admin";

export class ServerAuthenticationError extends Error {
  constructor(
    message = "Authentication is required."
  ) {
    super(message);

    this.name = "ServerAuthenticationError";
  }
}

export async function requireAuthenticatedUser(
  request: Request
): Promise<string> {
  const authorization =
    request.headers.get("authorization");

  if (!authorization) {
    throw new ServerAuthenticationError();
  }

  const match =
    /^Bearer\s+(\S+)$/i.exec(authorization);

  if (!match) {
    throw new ServerAuthenticationError(
      "Invalid authorization header."
    );
  }

  const token = match[1];

  const auth = getFirebaseAdminAuth();

  try {
    const decodedToken =
      await auth.verifyIdToken(token, true);

    if (!decodedToken.uid) {
      throw new ServerAuthenticationError(
        "The authentication token has no user identity."
      );
    }

    return decodedToken.uid;
  } catch {
    throw new ServerAuthenticationError(
      "The authentication session is invalid or expired."
    );
  }
}