import {
  describe,
  expect,
  it,
} from "vitest";

import type {
  HabitHistoryDay,
  HabitHistoryItem,
} from "../hooks/useHabitHistory";

import {
  validateHabitHistoryCalendarRange,
  getHabitHistoryCalendarMonthRange,
  doesHabitHistoryCalendarMonthOverlapRange,
  isHabitHistoryCalendarDateSelectable,
  indexHabitHistoryCalendarDays,
  buildHabitHistoryCalendarMonth,
  getAdjacentHabitHistoryCalendarMonth,
  resolveHabitHistoryCalendarSelectedDate,
  getHabitHistoryCalendarSelectedDay,
  formatHabitHistoryCalendarMonth,
  formatHabitHistoryCalendarDate,
  getHabitHistoryCalendarWeekdays,
  type HabitHistoryCalendarMonth,
} from "./historyCalendar";

/* =========================================================
   Test fixtures
========================================================= */

const TODAY = "2026-12-04";

const DECEMBER_RANGE = {
  startDate: "2026-12-01",
  endDate: TODAY,
};

function createItem(
  dateKey: string,
  index: number,
  notes = ""
): HabitHistoryItem {
  /*
   * Calendar utilities only inspect record dates,
   * record counts and notes.
   *
   * This deliberately minimal fixture isolates
   * calendar behavior from unrelated habit fields.
   */

  return {
    record: {
      id: `record-${dateKey}-${index}`,
      dateKey,
      notes,
    },
  } as HabitHistoryItem;
}

function createDay(
  dateKey: string,
  count: number,
  notesCount = 0
): HabitHistoryDay {
  return {
    dateKey,

    items: Array.from(
      { length: count },
      (_, index) =>
        createItem(
          dateKey,
          index,
          index < notesCount
            ? "Historical note"
            : ""
        )
    ),
  };
}

function createDecemberCalendar(
  days: HabitHistoryDay[] = []
): HabitHistoryCalendarMonth {
  return buildHabitHistoryCalendarMonth({
    month: "2026-12-01",
    today: TODAY,
    range: DECEMBER_RANGE,
    days,
  });
}

function getCells(
  calendar: HabitHistoryCalendarMonth
) {
  return calendar.weeks.flatMap(
    (week) => week.cells
  );
}

function getCell(
  calendar: HabitHistoryCalendarMonth,
  dateKey: string
) {
  const cell = getCells(calendar).find(
    (candidate) =>
      candidate.dateKey === dateKey
  );

  if (!cell) {
    throw new Error(
      "Calendar cell not found: " + dateKey
    );
  }

  return cell;
}

/* =========================================================
   Range validation
========================================================= */

describe("validateHabitHistoryCalendarRange", () => {
  it("accepts a valid historical range", () => {
    expect(() =>
      validateHabitHistoryCalendarRange(
        DECEMBER_RANGE,
        TODAY
      )
    ).not.toThrow();
  });

  it("accepts a single-day range", () => {
    expect(() =>
      validateHabitHistoryCalendarRange(
        {
          startDate: TODAY,
          endDate: TODAY,
        },
        TODAY
      )
    ).not.toThrow();
  });

  it("rejects reversed ranges", () => {
    expect(() =>
      validateHabitHistoryCalendarRange(
        {
          startDate: "2026-12-04",
          endDate: "2026-12-01",
        },
        TODAY
      )
    ).toThrow();
  });

  it("rejects future end dates", () => {
    expect(() =>
      validateHabitHistoryCalendarRange(
        {
          startDate: "2026-12-01",
          endDate: "2026-12-05",
        },
        TODAY
      )
    ).toThrow();
  });

  it("rejects invalid calendar dates", () => {
    expect(() =>
      validateHabitHistoryCalendarRange(
        {
          startDate: "2026-02-30",
          endDate: TODAY,
        },
        TODAY
      )
    ).toThrow();
  });

  it("rejects an invalid current date", () => {
    expect(() =>
      validateHabitHistoryCalendarRange(
        DECEMBER_RANGE,
        "invalid"
      )
    ).toThrow();
  });
});

/* =========================================================
   Monthly history ranges
========================================================= */

describe("getHabitHistoryCalendarMonthRange", () => {
  it("returns the entire range of a past month", () => {
    expect(
      getHabitHistoryCalendarMonthRange(
        "2026-11-15",
        TODAY
      )
    ).toEqual({
      startDate: "2026-11-01",
      endDate: "2026-11-30",
    });
  });

  it("limits the current month to today", () => {
    expect(
      getHabitHistoryCalendarMonthRange(
        "2026-12-01",
        TODAY
      )
    ).toEqual(DECEMBER_RANGE);
  });

  it("returns null for a future month", () => {
    expect(
      getHabitHistoryCalendarMonthRange(
        "2027-01-01",
        TODAY
      )
    ).toBeNull();
  });

  it("supports leap-year February", () => {
    expect(
      getHabitHistoryCalendarMonthRange(
        "2024-02-15",
        TODAY
      )
    ).toEqual({
      startDate: "2024-02-01",
      endDate: "2024-02-29",
    });
  });

  it("supports non-leap-year February", () => {
    expect(
      getHabitHistoryCalendarMonthRange(
        "2026-02-15",
        TODAY
      )
    ).toEqual({
      startDate: "2026-02-01",
      endDate: "2026-02-28",
    });
  });
});

/* =========================================================
   Range overlap
========================================================= */

describe("doesHabitHistoryCalendarMonthOverlapRange", () => {
  const range = {
    startDate: "2026-10-15",
    endDate: "2026-12-04",
  };

  it.each([
    "2026-10-01",
    "2026-11-01",
    "2026-12-01",
  ])("detects overlapping month %s", (month) => {
    expect(
      doesHabitHistoryCalendarMonthOverlapRange(
        month,
        range
      )
    ).toBe(true);
  });

  it.each([
    "2026-09-01",
    "2027-01-01",
  ])("rejects non-overlapping month %s", (month) => {
    expect(
      doesHabitHistoryCalendarMonthOverlapRange(
        month,
        range
      )
    ).toBe(false);
  });

  it("rejects reversed ranges", () => {
    expect(() =>
      doesHabitHistoryCalendarMonthOverlapRange(
        "2026-12-01",
        {
          startDate: "2026-12-04",
          endDate: "2026-12-01",
        }
      )
    ).toThrow();
  });
});

/* =========================================================
   Date selection eligibility
========================================================= */

describe("isHabitHistoryCalendarDateSelectable", () => {
  it.each([
    "2026-12-01",
    "2026-12-02",
    "2026-12-03",
    "2026-12-04",
  ])("allows available date %s", (dateKey) => {
    expect(
      isHabitHistoryCalendarDateSelectable(
        dateKey,
        DECEMBER_RANGE,
        TODAY
      )
    ).toBe(true);
  });

  it.each([
    "2026-11-30",
    "2026-12-05",
    "2027-01-01",
  ])("rejects unavailable date %s", (dateKey) => {
    expect(
      isHabitHistoryCalendarDateSelectable(
        dateKey,
        DECEMBER_RANGE,
        TODAY
      )
    ).toBe(false);
  });
});

/* =========================================================
   Date indexing
========================================================= */

describe("indexHabitHistoryCalendarDays", () => {
  it("indexes daily groups by date", () => {
    const first = createDay("2026-12-01", 3);
    const second = createDay("2026-12-02", 5);

    const indexed =
      indexHabitHistoryCalendarDays([
        first,
        second,
      ]);

    expect(indexed.size).toBe(2);

    expect(
      indexed.get(first.dateKey)
    ).toBe(first);

    expect(
      indexed.get(second.dateKey)
    ).toBe(second);
  });

  it("supports empty history", () => {
    expect(
      indexHabitHistoryCalendarDays([]).size
    ).toBe(0);
  });

  it("rejects duplicate daily groups", () => {
    expect(() =>
      indexHabitHistoryCalendarDays([
        createDay("2026-12-01", 3),
        createDay("2026-12-01", 5),
      ])
    ).toThrow("Duplicate calendar history date");
  });

  it("rejects invalid date keys", () => {
    expect(() =>
      indexHabitHistoryCalendarDays([
        createDay("invalid", 1),
      ])
    ).toThrow();
  });
});

/* =========================================================
   Calendar grid construction
========================================================= */

describe("buildHabitHistoryCalendarMonth: grid", () => {
  it("normalizes the displayed month", () => {
    const calendar =
      buildHabitHistoryCalendarMonth({
        month: "2026-12-03",
        today: TODAY,
        range: DECEMBER_RANGE,
        days: [],
      });

    expect(calendar.monthStart)
      .toBe("2026-12-01");

    expect(calendar.monthEnd)
      .toBe("2026-12-31");
  });

  it("starts on Monday and ends on Sunday", () => {
    const calendar =
      createDecemberCalendar();

    expect(calendar.gridStart)
      .toBe("2026-11-30");

    expect(calendar.gridEnd)
      .toBe("2027-01-03");
  });

  it("contains seven cells per week", () => {
    const calendar =
      createDecemberCalendar();

    for (const week of calendar.weeks) {
      expect(week.cells).toHaveLength(7);

      expect(week.startDate)
        .toBe(week.cells[0].dateKey);

      expect(week.endDate)
        .toBe(week.cells[6].dateKey);
    }
  });

  it.each([
    {
      month: "2021-02-01",
      endDate: "2021-02-28",
      expectedWeeks: 4,
      expectedDays: 28,
    },
    {
      month: "2024-02-01",
      endDate: "2024-02-29",
      expectedWeeks: 5,
      expectedDays: 29,
    },
    {
      month: "2026-11-01",
      endDate: "2026-11-30",
      expectedWeeks: 6,
      expectedDays: 30,
    },
    {
      month: "2026-08-01",
      endDate: "2026-08-31",
      expectedWeeks: 6,
      expectedDays: 31,
    },
  ])(
    "builds the correct grid for $month",
    ({
      month,
      endDate,
      expectedWeeks,
      expectedDays,
    }) => {
      const calendar =
        buildHabitHistoryCalendarMonth({
          month,
          today: TODAY,
          range: {
            startDate: month,
            endDate,
          },
          days: [],
        });

      expect(calendar.weeks)
        .toHaveLength(expectedWeeks);

      expect(
        getCells(calendar).filter(
          (cell) => cell.isCurrentMonth
        )
      ).toHaveLength(expectedDays);

      expect(calendar.selectableDays)
        .toBe(expectedDays);
    }
  );

  it("does not repeat dates within the grid", () => {
    const cells = getCells(
      createDecemberCalendar()
    );

    expect(
      new Set(
        cells.map((cell) => cell.dateKey)
      ).size
    ).toBe(cells.length);
  });

  it("assigns the correct day number", () => {
    const calendar =
      createDecemberCalendar();

    expect(
      getCell(calendar, "2026-12-04")
        .dayNumber
    ).toBe(4);

    expect(
      getCell(calendar, "2026-11-30")
        .dayNumber
    ).toBe(30);
  });
});

/* =========================================================
   Calendar cell states
========================================================= */

describe("buildHabitHistoryCalendarMonth: cell states", () => {
  it("identifies today", () => {
    const calendar =
      createDecemberCalendar();

    const cell = getCell(calendar, TODAY);

    expect(cell.isToday).toBe(true);
    expect(cell.isFuture).toBe(false);
    expect(cell.isSelectable).toBe(true);
  });

  it("identifies future dates", () => {
    const cell = getCell(
      createDecemberCalendar(),
      "2026-12-05"
    );

    expect(cell.isFuture).toBe(true);
    expect(cell.isSelectable).toBe(false);
    expect(cell.recordCount).toBeNull();
    expect(cell.notesCount).toBeNull();
  });

  it("distinguishes empty dates from unavailable dates", () => {
    const calendar =
      createDecemberCalendar();

    const emptyDate = getCell(
      calendar,
      "2026-12-02"
    );

    const unavailableDate = getCell(
      calendar,
      "2026-11-30"
    );

    expect(emptyDate.recordCount).toBe(0);
    expect(emptyDate.notesCount).toBe(0);
    expect(emptyDate.isSelectable).toBe(true);

    expect(unavailableDate.recordCount)
      .toBeNull();

    expect(unavailableDate.notesCount)
      .toBeNull();

    expect(unavailableDate.isSelectable)
      .toBe(false);
  });

  it("disables neighboring-month cells even when loaded", () => {
    const calendar =
      buildHabitHistoryCalendarMonth({
        month: "2026-12-01",
        today: TODAY,
        range: {
          startDate: "2026-11-25",
          endDate: TODAY,
        },
        days: [
          createDay("2026-11-30", 8),
        ],
      });

    const cell = getCell(
      calendar,
      "2026-11-30"
    );

    expect(cell.isCurrentMonth).toBe(false);
    expect(cell.isWithinRange).toBe(true);
    expect(cell.isSelectable).toBe(false);
    expect(cell.recordCount).toBe(8);
  });

  it("disables current-month dates outside a partial range", () => {
    const calendar =
      buildHabitHistoryCalendarMonth({
        month: "2026-12-01",
        today: TODAY,
        range: {
          startDate: "2026-12-03",
          endDate: TODAY,
        },
        days: [],
      });

    const cell = getCell(
      calendar,
      "2026-12-01"
    );

    expect(cell.isCurrentMonth).toBe(true);
    expect(cell.isFuture).toBe(false);
    expect(cell.isWithinRange).toBe(false);
    expect(cell.isSelectable).toBe(false);
    expect(cell.recordCount).toBeNull();
  });
});

/* =========================================================
   Calendar record counts
========================================================= */

describe("buildHabitHistoryCalendarMonth: record counts", () => {
  it("counts matching check-ins", () => {
    const calendar =
      createDecemberCalendar([
        createDay("2026-12-01", 15),
        createDay("2026-12-03", 7),
      ]);

    const cell = getCell(
      calendar,
      "2026-12-01"
    );

    expect(cell.recordCount).toBe(15);
    expect(cell.hasRecords).toBe(true);

    expect(calendar.recordedDays).toBe(2);
    expect(calendar.totalRecords).toBe(22);
    expect(calendar.selectableDays).toBe(4);
  });

  it("counts check-ins containing notes", () => {
    const calendar =
      createDecemberCalendar([
        createDay("2026-12-01", 10, 3),
        createDay("2026-12-02", 5, 2),
      ]);

    expect(
      getCell(calendar, "2026-12-01")
        .notesCount
    ).toBe(3);

    expect(calendar.recordsWithNotes)
      .toBe(5);
  });

  it("ignores whitespace-only notes", () => {
    const calendar =
      createDecemberCalendar([
        {
          dateKey: "2026-12-01",
          items: [
            createItem("2026-12-01", 0, " "),
            createItem("2026-12-01", 1, "\n\t"),
            createItem("2026-12-01", 2, "Note"),
          ],
        },
      ]);

    expect(calendar.totalRecords).toBe(3);
    expect(calendar.recordsWithNotes).toBe(1);
  });

  it("excludes neighboring months from monthly totals", () => {
    const calendar =
      buildHabitHistoryCalendarMonth({
        month: "2026-12-01",
        today: TODAY,
        range: {
          startDate: "2026-11-25",
          endDate: TODAY,
        },
        days: [
          createDay("2026-11-30", 100, 10),
          createDay("2026-12-01", 12, 2),
        ],
      });

    expect(calendar.totalRecords).toBe(12);
    expect(calendar.recordedDays).toBe(1);
    expect(calendar.recordsWithNotes).toBe(2);
  });

  it("excludes records outside the available range", () => {
    const calendar =
      buildHabitHistoryCalendarMonth({
        month: "2026-12-01",
        today: TODAY,
        range: {
          startDate: "2026-12-03",
          endDate: TODAY,
        },
        days: [
          createDay("2026-12-01", 50),
          createDay("2026-12-03", 10),
          createDay("2026-12-05", 20),
        ],
      });

    expect(calendar.totalRecords).toBe(10);
    expect(calendar.recordedDays).toBe(1);
  });

  it("supports months without matching records", () => {
    const calendar =
      createDecemberCalendar();

    expect(calendar.totalRecords).toBe(0);
    expect(calendar.recordedDays).toBe(0);
    expect(calendar.recordsWithNotes).toBe(0);
    expect(calendar.selectableDays).toBe(4);
  });

  it("supports 130 check-ins on a single date", () => {
    const calendar =
      createDecemberCalendar([
        createDay(TODAY, 130, 25),
      ]);

    expect(
      getCell(calendar, TODAY).recordCount
    ).toBe(130);

    expect(calendar.totalRecords).toBe(130);
    expect(calendar.recordsWithNotes).toBe(25);
    expect(calendar.recordedDays).toBe(1);
  });

  it("supports 4,030 check-ins across a full month", () => {
    const days = Array.from(
      { length: 31 },
      (_, index) =>
        createDay(
          `2026-10-${String(index + 1).padStart(2, "0")}`,
          130,
          10
        )
    );

    const calendar =
      buildHabitHistoryCalendarMonth({
        month: "2026-10-01",
        today: TODAY,
        range: {
          startDate: "2026-10-01",
          endDate: "2026-10-31",
        },
        days,
      });

    expect(calendar.totalRecords).toBe(4030);
    expect(calendar.recordedDays).toBe(31);
    expect(calendar.recordsWithNotes).toBe(310);
    expect(calendar.selectableDays).toBe(31);
  });
});

/* =========================================================
   Calendar navigation
========================================================= */

describe("getAdjacentHabitHistoryCalendarMonth", () => {
  it("navigates to the previous month", () => {
    expect(
      getAdjacentHabitHistoryCalendarMonth(
        "2026-12-04",
        -1,
        TODAY
      )
    ).toBe("2026-11-01");
  });

  it("navigates to the next historical month", () => {
    expect(
      getAdjacentHabitHistoryCalendarMonth(
        "2026-11-30",
        1,
        TODAY
      )
    ).toBe("2026-12-01");
  });

  it("supports backward year transitions", () => {
    expect(
      getAdjacentHabitHistoryCalendarMonth(
        "2026-01-01",
        -1,
        TODAY
      )
    ).toBe("2025-12-01");
  });

  it("supports forward year transitions", () => {
    expect(
      getAdjacentHabitHistoryCalendarMonth(
        "2025-12-31",
        1,
        TODAY
      )
    ).toBe("2026-01-01");
  });

  it("prevents navigation into future months", () => {
    expect(
      getAdjacentHabitHistoryCalendarMonth(
        "2026-12-01",
        1,
        TODAY
      )
    ).toBeNull();
  });

  it("rejects invalid navigation directions", () => {
    expect(() =>
      getAdjacentHabitHistoryCalendarMonth(
        "2026-12-01",
        0 as -1 | 1,
        TODAY
      )
    ).toThrow();
  });
});

/* =========================================================
   Automatic date selection
========================================================= */

describe("resolveHabitHistoryCalendarSelectedDate", () => {
  it("preserves an available selected date", () => {
    expect(
      resolveHabitHistoryCalendarSelectedDate(
        createDecemberCalendar(),
        "2026-12-02"
      )
    ).toBe("2026-12-02");
  });

  it("defaults to today when available", () => {
    expect(
      resolveHabitHistoryCalendarSelectedDate(
        createDecemberCalendar([
          createDay("2026-12-01", 10),
        ]),
        null
      )
    ).toBe(TODAY);
  });

  it("replaces an unavailable selection", () => {
    expect(
      resolveHabitHistoryCalendarSelectedDate(
        createDecemberCalendar(),
        "2026-12-20"
      )
    ).toBe(TODAY);
  });

  it("selects the latest recorded historical date", () => {
    const calendar =
      buildHabitHistoryCalendarMonth({
        month: "2026-11-01",
        today: TODAY,
        range: {
          startDate: "2026-11-01",
          endDate: "2026-11-30",
        },
        days: [
          createDay("2026-11-03", 5),
          createDay("2026-11-20", 2),
          createDay("2026-11-12", 10),
        ],
      });

    expect(
      resolveHabitHistoryCalendarSelectedDate(
        calendar,
        null
      )
    ).toBe("2026-11-20");
  });

  it("selects the latest available date when history is empty", () => {
    const calendar =
      buildHabitHistoryCalendarMonth({
        month: "2026-11-01",
        today: TODAY,
        range: {
          startDate: "2026-11-05",
          endDate: "2026-11-15",
        },
        days: [],
      });

    expect(
      resolveHabitHistoryCalendarSelectedDate(
        calendar,
        null
      )
    ).toBe("2026-11-15");
  });

  it("returns null when no dates are available", () => {
    const calendar =
      buildHabitHistoryCalendarMonth({
        month: "2026-10-01",
        today: TODAY,
        range: DECEMBER_RANGE,
        days: [],
      });

    expect(
      resolveHabitHistoryCalendarSelectedDate(
        calendar,
        null
      )
    ).toBeNull();
  });
});

/* =========================================================
   Selected-day records
========================================================= */

describe("getHabitHistoryCalendarSelectedDay", () => {
  it("returns the original matching daily group", () => {
    const day = createDay("2026-12-02", 5);

    const calendar =
      createDecemberCalendar([day]);

    expect(
      getHabitHistoryCalendarSelectedDay(
        calendar,
        [day],
        day.dateKey
      )
    ).toBe(day);
  });

  it("returns an empty group for an available empty date", () => {
    expect(
      getHabitHistoryCalendarSelectedDay(
        createDecemberCalendar(),
        [],
        "2026-12-02"
      )
    ).toEqual({
      dateKey: "2026-12-02",
      items: [],
    });
  });

  it("returns null without a selected date", () => {
    expect(
      getHabitHistoryCalendarSelectedDay(
        createDecemberCalendar(),
        [],
        null
      )
    ).toBeNull();
  });

  it.each([
    "2026-11-30",
    "2026-12-05",
    "2027-01-01",
  ])(
    "returns null for unavailable date %s",
    (dateKey) => {
      expect(
        getHabitHistoryCalendarSelectedDay(
          createDecemberCalendar(),
          [],
          dateKey
        )
      ).toBeNull();
    }
  );
});

/* =========================================================
   Calendar formatting
========================================================= */

describe("Calendar formatting", () => {
  it("formats month and year", () => {
    expect(
      formatHabitHistoryCalendarMonth(
        "2026-12-01",
        "en-US"
      )
    ).toBe("December 2026");
  });

  it("formats a complete calendar date", () => {
    expect(
      formatHabitHistoryCalendarDate(
        TODAY,
        "en-US"
      )
    ).toBe("Friday, December 4, 2026");
  });

  it("supports localized month names", () => {
    expect(
      formatHabitHistoryCalendarMonth(
        "2026-12-01",
        "fr-FR"
      )
    ).toBe("décembre 2026");
  });

  it("provides seven Monday-first weekday headings", () => {
    const weekdays =
      getHabitHistoryCalendarWeekdays("en-US");

    expect(weekdays).toHaveLength(7);

    expect(
      weekdays.map((day) => day.id)
    ).toEqual([
      "monday",
      "tuesday",
      "wednesday",
      "thursday",
      "friday",
      "saturday",
      "sunday",
    ]);

    expect(
      weekdays.map((day) => day.shortLabel)
    ).toEqual([
      "Mon",
      "Tue",
      "Wed",
      "Thu",
      "Fri",
      "Sat",
      "Sun",
    ]);
  });

  it("provides full weekday labels", () => {
    const weekdays =
      getHabitHistoryCalendarWeekdays("en-US");

    expect(
      weekdays.map((day) => day.longLabel)
    ).toEqual([
      "Monday",
      "Tuesday",
      "Wednesday",
      "Thursday",
      "Friday",
      "Saturday",
      "Sunday",
    ]);
  });
});

/* =========================================================
   Input preservation
========================================================= */

describe("Calendar input preservation", () => {
  it("does not mutate the original history groups", () => {
    const days = [
      createDay("2026-12-03", 5, 2),
      createDay("2026-12-01", 10, 3),
    ];

    const original =
      JSON.stringify(days);

    createDecemberCalendar(days);

    expect(JSON.stringify(days))
      .toBe(original);
  });

  it("produces identical counts regardless of input ordering", () => {
    const days = [
      createDay("2026-12-01", 5, 1),
      createDay("2026-12-03", 10, 2),
    ];

    const first =
      createDecemberCalendar(days);

    const second =
      createDecemberCalendar(
        [...days].reverse()
      );

    expect(first).toEqual(second);
  });
});