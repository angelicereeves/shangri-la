import "server-only";

export const MAX_RELATIONSHIP_REQUEST_BYTES = 128 * 1024;

export class RelationshipRequestError extends Error {
  constructor(
    public readonly code:
      | "VALIDATION_FAILED"
      | "REQUEST_TOO_LARGE",
  ) {
    super(code);
    this.name = "RelationshipRequestError";
  }
}

export async function readRelationshipRequest(
  request: Request,
): Promise<unknown> {
  const contentType = request.headers
    .get("content-type")
    ?.split(";")[0]
    ?.trim()
    .toLowerCase();

  if (contentType !== "application/json") {
    throw new RelationshipRequestError(
      "VALIDATION_FAILED",
    );
  }

  const contentLength =
    request.headers.get("content-length");

  if (contentLength !== null) {
    if (!/^\d+$/.test(contentLength)) {
      throw new RelationshipRequestError(
        "VALIDATION_FAILED",
      );
    }

    if (
      Number(contentLength) >
      MAX_RELATIONSHIP_REQUEST_BYTES
    ) {
      throw new RelationshipRequestError(
        "REQUEST_TOO_LARGE",
      );
    }
  }

  if (!request.body) {
    throw new RelationshipRequestError(
      "VALIDATION_FAILED",
    );
  }

  const reader = request.body.getReader();

  const decoder = new TextDecoder("utf-8", {
    fatal: true,
  });

  let size = 0;
  let text = "";

  try {
    while (true) {
      const { done, value } = await reader.read();

      if (done) {
        break;
      }

      size += value.byteLength;

      if (size > MAX_RELATIONSHIP_REQUEST_BYTES) {
        throw new RelationshipRequestError(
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
    try {
      await reader.cancel();
    } catch {
      // Preserve the original request failure.
    }

    if (error instanceof RelationshipRequestError) {
      throw error;
    }

    throw new RelationshipRequestError(
      "VALIDATION_FAILED",
    );
  } finally {
    reader.releaseLock();
  }
}
