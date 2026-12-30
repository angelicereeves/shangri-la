import { describe, expect, it } from "vitest";

import type {
  RelationshipRecord,
} from "@/types/relationship/connections";

import {
  nextRelationshipDate,
  getUpcomingRelationshipDates,
  formatDaysUntil,
  formatOverviewDate,
} from "./overviewDates";

function record(
  overrides: Partial<RelationshipRecord> = {},
): RelationshipRecord {
  return {
    id: "relationship-a",
    ownerUserId: "user-a",
    name: "Partner",
    category: "romantic",
    customCategory: null,
    description: null,
    color: "#8b5cf6",
    icon: null,
    startDate: "2020-06-15",
    importantDates: [],
    privateNotes: null,
    connectionId: "connection-a",
    status: "active",
    createdAt: "2020-06-15T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    archivedAt: null,
    ...overrides,
  };
}

describe("Relationship overview dates", () => {
  it("recognizes an event occurring today", () => {
    expect(
      nextRelationshipDate(
        "2026-12-30", false, "2026-12-30",
      ),
    ).toEqual({
      date: "2026-12-30",
      daysUntil: 0,
    });
  });

  it("recognizes tomorrow", () => {
    expect(
      nextRelationshipDate(
        "2026-12-31", false, "2026-12-30",
      ),
    ).toEqual({
      date: "2026-12-31",
      daysUntil: 1,
    });
  });

  it("handles annual recurrence across years", () => {
    expect(
      nextRelationshipDate(
        "2020-01-01", true, "2026-12-30",
      ),
    ).toEqual({
      date: "2027-01-01",
      daysUntil: 2,
    });
  });

  it("handles an anniversary occurring today", () => {
    expect(
      nextRelationshipDate(
        "2020-12-30", true, "2026-12-30",
      ),
    ).toEqual({
      date: "2026-12-30",
      daysUntil: 0,
    });
  });

  it("excludes expired one-time events", () => {
    expect(
      nextRelationshipDate(
        "2026-12-29", false, "2026-12-30",
      ),
    ).toBeNull();
  });

  it("preserves future original dates", () => {
    expect(
      nextRelationshipDate(
        "2028-01-01", true, "2027-12-31",
      ),
    ).toEqual({
      date: "2028-01-01",
      daysUntil: 1,
    });
  });

  it("observes leap-day recurrence on February 28", () => {
    expect(
      nextRelationshipDate(
        "2020-02-29", true, "2027-02-27",
      ),
    ).toEqual({
      date: "2027-02-28",
      daysUntil: 1,
    });
  });

  it("preserves leap day in leap years", () => {
    expect(
      nextRelationshipDate(
        "2020-02-29", true, "2028-02-28",
      ),
    ).toEqual({
      date: "2028-02-29",
      daysUntil: 1,
    });
  });

  it.each([
    "",
    "invalid",
    "2026-02-30",
    "2026-13-01",
    "2026-1-1",
  ])("rejects invalid date %s", (value) => {
    expect(
      nextRelationshipDate(
        value, true, "2026-12-30",
      ),
    ).toBeNull();
  });

  it("rejects an invalid current date", () => {
    expect(
      nextRelationshipDate(
        "2026-12-30", true, "invalid",
      ),
    ).toBeNull();
  });

  it("includes anniversaries and custom dates", () => {
    const events = getUpcomingRelationshipDates(
      [
        record({
          importantDates: [
            {
              id: "birthday",
              label: "Birthday",
              date: "1995-01-01",
              repeatsAnnually: true,
            },
          ],
        }),
      ],
      "2026-12-30",
    );

    expect(events.map((event) => event.label)).toEqual([
      "Birthday",
      "Relationship anniversary",
    ]);

    expect(events[0].daysUntil).toBe(2);
    expect(events[0].relationshipName).toBe("Partner");
  });

  it("excludes archived relationships", () => {
    expect(
      getUpcomingRelationshipDates(
        [record({ status: "archived" })],
        "2026-12-30",
      ),
    ).toEqual([]);
  });

  it("supports relationships without dates", () => {
    expect(
      getUpcomingRelationshipDates(
        [record({ startDate: null })],
        "2026-12-30",
      ),
    ).toEqual([]);
  });

  it("excludes expired custom dates", () => {
    expect(
      getUpcomingRelationshipDates(
        [
          record({
            startDate: null,
            importantDates: [
              {
                id: "expired",
                label: "Past event",
                date: "2026-01-01",
                repeatsAnnually: false,
              },
            ],
          }),
        ],
        "2026-12-30",
      ),
    ).toEqual([]);
  });

  it("formats dates without shifting calendar days", () => {
    expect(
      formatOverviewDate("2026-12-30", "en-US"),
    ).toBe("Dec 30, 2026");
  });

  it("formats relative date labels", () => {
    expect(formatDaysUntil(0)).toBe("Today");
    expect(formatDaysUntil(1)).toBe("Tomorrow");
    expect(formatDaysUntil(10)).toBe("In 10 days");
  });
});
