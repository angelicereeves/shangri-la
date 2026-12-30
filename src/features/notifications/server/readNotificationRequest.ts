import "server-only";

import {
  RelationshipDomainError,
} from "@/features/relationship/shared/relationshipError";

export const MAX_NOTIFICATION_REQUEST_BYTES =
  32 * 1024;

export async function readNotificationRequest(
  request: Request,
): Promise<unknown> {
  const contentType =
    request.headers.get("content-type")
      ?.split(";")[0]
      .trim()
      .toLowerCase();

  if (contentType !== "application/json") {
    throw new RelationshipDomainError(
      "VALIDATION_FAILED",
    );
  }

  const declaredLength =
    request.headers.get("content-length");

  if (declaredLength !== null) {
    if (!/^\d+$/.test(declaredLength)) {
      throw new RelationshipDomainError(
        "VALIDATION_FAILED",
      );
    }

    if (
      Number(declaredLength) >
      MAX_NOTIFICATION_REQUEST_BYTES
    ) {
      throw new RelationshipDomainError(
        "REQUEST_TOO_LARGE",
      );
    }
  }

  if (request.body === null) {
    throw new RelationshipDomainError(
      "VALIDATION_FAILED",
    );
  }

  const reader = request.body.getReader();

  const decoder = new TextDecoder(
    "utf-8",
    { fatal: true },
  );

  let size = 0;
  let text = "";

  try {
    while (true) {
      const { done, value } =
        await reader.read();

      if (done) {
        break;
      }

      size += value.byteLength;

      if (
        size > MAX_NOTIFICATION_REQUEST_BYTES
      ) {
        await reader.cancel().catch(
          () => undefined,
        );

        throw new RelationshipDomainError(
          "REQUEST_TOO_LARGE",
        );
      }

      text += decoder.decode(value, {
        stream: true,
      });
    }

    text += decoder.decode();

    return JSON.parse(text) as unknown;
  } catch (error) {
    if (
      error instanceof RelationshipDomainError
    ) {
      throw error;
    }

    throw new RelationshipDomainError(
      "VALIDATION_FAILED",
    );
  } finally {
    reader.releaseLock();
  }
}
