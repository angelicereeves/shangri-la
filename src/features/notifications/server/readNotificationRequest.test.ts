import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

import {
  MAX_NOTIFICATION_REQUEST_BYTES,
  readNotificationRequest,
} from "./readNotificationRequest";

function request(
  body: string,
  headers: Record<string, string> = {},
): Request {
  return new Request(
    "http://localhost/api/notifications",
    {
      method: "POST",

      headers: {
        "content-type": "application/json",
        ...headers,
      },

      body,
    },
  );
}

describe("notification request parsing", () => {
  it("parses valid JSON", async () => {
    const input = {
      operation: "unreadCount",
      input: {},
    };

    await expect(
      readNotificationRequest(
        request(JSON.stringify(input)),
      ),
    ).resolves.toEqual(input);
  });

  it("accepts a JSON content type with charset", async () => {
    await expect(
      readNotificationRequest(
        request("{}", {
          "content-type":
            "application/json; charset=utf-8",
        }),
      ),
    ).resolves.toEqual({});
  });

  it("rejects unsupported content types", async () => {
    await expect(
      readNotificationRequest(
        request("{}", {
          "content-type": "text/plain",
        }),
      ),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
  });

  it("rejects malformed JSON", async () => {
    await expect(
      readNotificationRequest(
        request("{invalid"),
      ),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
  });

  it("rejects empty bodies", async () => {
    await expect(
      readNotificationRequest(
        request(""),
      ),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
  });

  it("rejects excessive declared request sizes", async () => {
    await expect(
      readNotificationRequest(
        request("{}", {
          "content-length": String(
            MAX_NOTIFICATION_REQUEST_BYTES + 1,
          ),
        }),
      ),
    ).rejects.toMatchObject({
      code: "REQUEST_TOO_LARGE",
    });
  });

  it("rejects oversized bodies without content length", async () => {
    await expect(
      readNotificationRequest(
        request(
          "a".repeat(
            MAX_NOTIFICATION_REQUEST_BYTES + 1,
          ),
        ),
      ),
    ).rejects.toMatchObject({
      code: "REQUEST_TOO_LARGE",
    });
  });

  it("rejects misleading content lengths", async () => {
    await expect(
      readNotificationRequest(
        request(
          "a".repeat(
            MAX_NOTIFICATION_REQUEST_BYTES + 1,
          ),
          {
            "content-length": "2",
          },
        ),
      ),
    ).rejects.toMatchObject({
      code: "REQUEST_TOO_LARGE",
    });
  });

  it("measures UTF-8 bytes rather than character count", async () => {
    await expect(
      readNotificationRequest(
        request(
          JSON.stringify({
            value: "é".repeat(
              MAX_NOTIFICATION_REQUEST_BYTES / 2,
            ),
          }),
        ),
      ),
    ).rejects.toMatchObject({
      code: "REQUEST_TOO_LARGE",
    });
  });
});
