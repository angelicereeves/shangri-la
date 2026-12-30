import {
  describe,
  expect,
  it,
} from "vitest";

import {
  formatNotificationTime,
  formatNotificationExactTime,
} from "./notificationTime";

const now = Date.parse(
  "2026-12-28T12:00:00.000Z",
);

describe("notification timestamps", () => {
  it("formats recent notifications", () => {
    expect(
      formatNotificationTime(
        "2026-12-28T11:59:45.000Z",
        now,
        "en-US",
      ),
    ).toBe("Just now");
  });

  it("formats elapsed minutes", () => {
    expect(
      formatNotificationTime(
        "2026-12-28T11:55:00.000Z",
        now,
        "en-US",
      ),
    ).toBe("5 min. ago");
  });

  it("formats elapsed hours", () => {
    expect(
      formatNotificationTime(
        "2026-12-28T09:00:00.000Z",
        now,
        "en-US",
      ),
    ).toBe("3 hr. ago");
  });

  it("formats elapsed days", () => {
    expect(
      formatNotificationTime(
        "2026-12-26T12:00:00.000Z",
        now,
        "en-US",
      ),
    ).toBe("2 days ago");
  });

  it("formats older notifications as dates", () => {
    expect(
      formatNotificationTime(
        "2026-12-01T12:00:00.000Z",
        now,
        "en-US",
      ),
    ).toContain("2026");
  });

  it("handles invalid timestamps", () => {
    expect(
      formatNotificationTime("invalid", now),
    ).toBe("Unknown time");

    expect(
      formatNotificationExactTime("invalid"),
    ).toBe("Unknown time");
  });

  it("handles small clock differences", () => {
    expect(
      formatNotificationTime(
        "2026-12-28T12:00:10.000Z",
        now,
        "en-US",
      ),
    ).toBe("Just now");
  });

  it("provides an exact timestamp", () => {
    expect(
      formatNotificationExactTime(
        "2026-12-28T12:00:00.000Z",
        "en-US",
      ),
    ).toContain("2026");
  });
});
