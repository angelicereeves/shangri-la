import {
  describe,
  expect,
  it,
} from "vitest";

import {
  relationshipApiRequestSchema,
} from "@/lib/validation/relationship/api";

import type {
  RelationshipOperationInput,
  RelationshipParsedOperationInput,
} from "../relationshipResponseRegistry";

import {
  getRelationshipContextualResponseSchema,
} from "../relationshipContextualResponseRegistry";

const actorUserId = "owner-1";
const relationshipId = "relationship-1";
const timestamp = "2026-12-29T12:00:00.000Z";

function createRecord() {
  return {
    id: relationshipId,
    ownerUserId: actorUserId,

    name: "Alex",
    category: "friendship" as const,
    customCategory: null,
    description: null,
    color: null,
    icon: null,
    startDate: null,
    importantDates: [],
    privateNotes: null,

    connectionId: null,
    status: "active" as const,

    createdAt: timestamp,
    updatedAt: timestamp,
    archivedAt: null,
  };
}

function createArchivedRecord() {
  return {
    ...createRecord(),
    status: "archived" as const,
    archivedAt: timestamp,
  };
}

type RecordOperation =
  | "record.create"
  | "record.update"
  | "record.archive"
  | "record.restore"
  | "record.get"
  | "record.list";

function responseSchema<
  Operation extends RecordOperation,
>(
  operation: Operation,
  input: RelationshipOperationInput<Operation>,
) {
  const request = relationshipApiRequestSchema.parse({
    operation,
    input,
  });

  return getRelationshipContextualResponseSchema(
    operation,
    request.input as RelationshipParsedOperationInput<Operation>,
    actorUserId,
  );
}

describe("Contextual relationship creation", () => {
  const schema = responseSchema("record.create", {
    name: "Alex",
    category: "friendship",
  });

  it("accepts the expected newly created record", () => {
    expect(
      schema.safeParse(createRecord()).success,
    ).toBe(true);
  });

  it("rejects a record belonging to another account", () => {
    expect(
      schema.safeParse({
        ...createRecord(),
        ownerUserId: "other-owner",
      }).success,
    ).toBe(false);
  });

  it("rejects an already connected record", () => {
    expect(
      schema.safeParse({
        ...createRecord(),
        connectionId: "connection-1",
      }).success,
    ).toBe(false);
  });

  it("rejects an archived creation result", () => {
    expect(
      schema.safeParse(createArchivedRecord()).success,
    ).toBe(false);
  });

  it.each([
    ["name", "Unexpected name"],
    ["category", "family"],
    ["description", "Unexpected description"],
    ["color", "#ff0000"],
    ["icon", "heart"],
    ["startDate", "2026-01-01"],
    ["privateNotes", "Unexpected private notes"],
    [
      "importantDates",
      [{
        id: "date-1",
        label: "Birthday",
        date: "2026-01-01",
        repeatsAnnually: true,
      }],
    ],
  ] as const)(
    "rejects unexpected presentation field %s",
    (field, value) => {
      expect(
        schema.safeParse({
          ...createRecord(),
          [field]: value,
        }).success,
      ).toBe(false);
    },
  );

  it("accepts normalized presentation values", () => {
    const normalizedSchema = responseSchema(
      "record.create",
      {
        name: "  Alex  ",
        category: "friendship",
        description: "  Close friend  ",
        color: "#AABBCC",
        icon: "  heart  ",
      },
    );

    expect(
      normalizedSchema.safeParse({
        ...createRecord(),
        description: "Close friend",
        color: "#aabbcc",
        icon: "heart",
      }).success,
    ).toBe(true);
  });

  it("preserves private note whitespace", () => {
    const privateNotes = "  Private note  ";

    const notesSchema = responseSchema(
      "record.create",
      {
        name: "Alex",
        category: "friendship",
        privateNotes,
      },
    );

    expect(
      notesSchema.safeParse({
        ...createRecord(),
        privateNotes,
      }).success,
    ).toBe(true);

    expect(
      notesSchema.safeParse({
        ...createRecord(),
        privateNotes: privateNotes.trim(),
      }).success,
    ).toBe(false);
  });

  it("accepts a matching custom category", () => {
    const customSchema = responseSchema(
      "record.create",
      {
        name: "Alex",
        category: "custom",
        customCategory: "  Chosen family  ",
      },
    );

    expect(
      customSchema.safeParse({
        ...createRecord(),
        category: "custom",
        customCategory: "Chosen family",
      }).success,
    ).toBe(true);
  });

  it("rejects an unrelated custom category", () => {
    const customSchema = responseSchema(
      "record.create",
      {
        name: "Alex",
        category: "custom",
        customCategory: "Chosen family",
      },
    );

    expect(
      customSchema.safeParse({
        ...createRecord(),
        category: "custom",
        customCategory: "Other category",
      }).success,
    ).toBe(false);
  });
});

describe("Contextual relationship updates", () => {
  const schema = responseSchema("record.update", {
    relationshipId,
    updates: {
      name: "  Updated name  ",
    },
  });

  function updatedRecord() {
    return {
      ...createRecord(),
      name: "Updated name",
    };
  }

  it("accepts the normalized requested update", () => {
    expect(
      schema.safeParse(updatedRecord()).success,
    ).toBe(true);
  });

  it("rejects an unrelated record identifier", () => {
    expect(
      schema.safeParse({
        ...updatedRecord(),
        id: "unrelated-record",
      }).success,
    ).toBe(false);
  });

  it("rejects a different record owner", () => {
    expect(
      schema.safeParse({
        ...updatedRecord(),
        ownerUserId: "other-owner",
      }).success,
    ).toBe(false);
  });

  it("rejects an unapplied update", () => {
    expect(
      schema.safeParse(createRecord()).success,
    ).toBe(false);
  });

  it("rejects an archived update result", () => {
    expect(
      schema.safeParse({
        ...createArchivedRecord(),
        name: "Updated name",
      }).success,
    ).toBe(false);
  });

  it("allows an existing connection", () => {
    expect(
      schema.safeParse({
        ...updatedRecord(),
        connectionId: "connection-1",
      }).success,
    ).toBe(true);
  });

  it("allows presentation fields omitted from the request", () => {
    expect(
      schema.safeParse({
        ...updatedRecord(),
        description: "Existing description",
        privateNotes: "Existing private notes",
        color: "#112233",
      }).success,
    ).toBe(true);
  });

  it("accepts an idempotent presentation update", () => {
    const unchangedSchema = responseSchema(
      "record.update",
      {
        relationshipId,
        updates: {
          name: "Alex",
        },
      },
    );

    expect(
      unchangedSchema.safeParse(createRecord()).success,
    ).toBe(true);
  });

  it("requires explicitly cleared fields to be null", () => {
    const clearSchema = responseSchema(
      "record.update",
      {
        relationshipId,
        updates: {
          description: null,
          privateNotes: null,
        },
      },
    );

    expect(
      clearSchema.safeParse(createRecord()).success,
    ).toBe(true);

    expect(
      clearSchema.safeParse({
        ...createRecord(),
        description: "Not cleared",
      }).success,
    ).toBe(false);

    expect(
      clearSchema.safeParse({
        ...createRecord(),
        privateNotes: "Not cleared",
      }).success,
    ).toBe(false);
  });
});

describe("Contextual important date updates", () => {
  const importantDates = [
    {
      id: "date-1",
      label: "Birthday",
      date: "2026-01-01",
      repeatsAnnually: true,
    },
    {
      id: "date-2",
      label: "Anniversary",
      date: "2026-02-01",
      repeatsAnnually: false,
    },
  ];

  const schema = responseSchema("record.update", {
    relationshipId,
    updates: {
      importantDates,
    },
  });

  it("accepts the exact requested important dates", () => {
    expect(
      schema.safeParse({
        ...createRecord(),
        importantDates,
      }).success,
    ).toBe(true);
  });

  it("rejects reordered important dates", () => {
    expect(
      schema.safeParse({
        ...createRecord(),
        importantDates: [...importantDates].reverse(),
      }).success,
    ).toBe(false);
  });

  it("rejects missing important dates", () => {
    expect(
      schema.safeParse({
        ...createRecord(),
        importantDates: importantDates.slice(0, 1),
      }).success,
    ).toBe(false);
  });

  it("rejects unexpected additional important dates", () => {
    expect(
      schema.safeParse({
        ...createRecord(),
        importantDates: [
          ...importantDates,
          {
            id: "date-3",
            label: "Extra date",
            date: "2026-03-01",
            repeatsAnnually: false,
          },
        ],
      }).success,
    ).toBe(false);
  });

  it.each([
    ["id", "different-date"],
    ["label", "Different label"],
    ["date", "2026-03-01"],
    ["repeatsAnnually", false],
  ] as const)(
    "rejects mismatched important date field %s",
    (field, value) => {
      expect(
        schema.safeParse({
          ...createRecord(),
          importantDates: [
            {
              ...importantDates[0],
              [field]: value,
            },
            importantDates[1],
          ],
        }).success,
      ).toBe(false);
    },
  );

  it("accepts an explicitly emptied important date list", () => {
    const clearSchema = responseSchema(
      "record.update",
      {
        relationshipId,
        updates: {
          importantDates: [],
        },
      },
    );

    expect(
      clearSchema.safeParse(createRecord()).success,
    ).toBe(true);

    expect(
      clearSchema.safeParse({
        ...createRecord(),
        importantDates,
      }).success,
    ).toBe(false);
  });
});

describe("Contextual relationship lifecycle responses", () => {
  it.each([
    "record.archive",
    "record.restore",
    "record.get",
  ] as const)(
    "%s rejects another record identifier",
    (operation) => {
      const schema = responseSchema(operation, {
        relationshipId,
      });

      const record =
        operation === "record.archive"
          ? createArchivedRecord()
          : createRecord();

      expect(
        schema.safeParse({
          ...record,
          id: "other-record",
        }).success,
      ).toBe(false);
    },
  );

  it.each([
    "record.archive",
    "record.restore",
    "record.get",
  ] as const)(
    "%s rejects another record owner",
    (operation) => {
      const schema = responseSchema(operation, {
        relationshipId,
      });

      const record =
        operation === "record.archive"
          ? createArchivedRecord()
          : createRecord();

      expect(
        schema.safeParse({
          ...record,
          ownerUserId: "other-owner",
        }).success,
      ).toBe(false);
    },
  );

  it("accepts an archived archive result", () => {
    expect(
      responseSchema("record.archive", {
        relationshipId,
      }).safeParse(createArchivedRecord()).success,
    ).toBe(true);
  });

  it("rejects an active archive result", () => {
    expect(
      responseSchema("record.archive", {
        relationshipId,
      }).safeParse(createRecord()).success,
    ).toBe(false);
  });

  it("accepts an active restore result", () => {
    expect(
      responseSchema("record.restore", {
        relationshipId,
      }).safeParse(createRecord()).success,
    ).toBe(true);
  });

  it("rejects an archived restore result", () => {
    expect(
      responseSchema("record.restore", {
        relationshipId,
      }).safeParse(createArchivedRecord()).success,
    ).toBe(false);
  });

  it("allows retrieval of active and archived records", () => {
    const schema = responseSchema("record.get", {
      relationshipId,
    });

    expect(
      schema.safeParse(createRecord()).success,
    ).toBe(true);

    expect(
      schema.safeParse(createArchivedRecord()).success,
    ).toBe(true);
  });
});

describe("Contextual relationship pagination", () => {
  const first = createRecord();

  const second = {
    ...createRecord(),
    id: "relationship-2",
  };

  const schema = responseSchema("record.list", {
    limit: 2,
    status: "active",
  });

  it("accepts an empty terminal page", () => {
    expect(
      schema.safeParse({
        records: [],
        nextCursor: null,
      }).success,
    ).toBe(true);
  });

  it("accepts a partial terminal page", () => {
    expect(
      schema.safeParse({
        records: [first],
        nextCursor: null,
      }).success,
    ).toBe(true);
  });

  it("accepts a full terminal page", () => {
    expect(
      schema.safeParse({
        records: [first, second],
        nextCursor: null,
      }).success,
    ).toBe(true);
  });

  it("accepts a full continuation page", () => {
    expect(
      schema.safeParse({
        records: [first, second],
        nextCursor: second.id,
      }).success,
    ).toBe(true);
  });

  it("rejects a partial continuation page", () => {
    expect(
      schema.safeParse({
        records: [first],
        nextCursor: first.id,
      }).success,
    ).toBe(false);
  });

  it("rejects a page exceeding the requested limit", () => {
    expect(
      schema.safeParse({
        records: [
          first,
          second,
          {
            ...createRecord(),
            id: "relationship-3",
          },
        ],
        nextCursor: null,
      }).success,
    ).toBe(false);
  });

  it("rejects a foreign record within an otherwise valid page", () => {
    expect(
      schema.safeParse({
        records: [
          first,
          {
            ...second,
            ownerUserId: "other-owner",
          },
        ],
        nextCursor: null,
      }).success,
    ).toBe(false);
  });

  it("rejects records outside the requested status filter", () => {
    expect(
      schema.safeParse({
        records: [
          first,
          {
            ...createArchivedRecord(),
            id: second.id,
          },
        ],
        nextCursor: null,
      }).success,
    ).toBe(false);
  });

  it("allows mixed statuses without a status filter", () => {
    const unfilteredSchema = responseSchema(
      "record.list",
      { limit: 2 },
    );

    expect(
      unfilteredSchema.safeParse({
        records: [
          first,
          {
            ...createArchivedRecord(),
            id: second.id,
          },
        ],
        nextCursor: null,
      }).success,
    ).toBe(true);
  });

  it("accepts a page after the requested cursor", () => {
    const nextSchema = responseSchema(
      "record.list",
      {
        limit: 2,
        afterId: first.id,
      },
    );

    expect(
      nextSchema.safeParse({
        records: [second],
        nextCursor: null,
      }).success,
    ).toBe(true);
  });

  it("rejects a repeated starting cursor", () => {
    const nextSchema = responseSchema(
      "record.list",
      {
        limit: 2,
        afterId: first.id,
      },
    );

    expect(
      nextSchema.safeParse({
        records: [first, second],
        nextCursor: null,
      }).success,
    ).toBe(false);
  });

  it("rejects duplicate record identifiers", () => {
    expect(
      schema.safeParse({
        records: [first, first],
        nextCursor: null,
      }).success,
    ).toBe(false);
  });

  it("rejects an unrelated continuation cursor", () => {
    expect(
      schema.safeParse({
        records: [first, second],
        nextCursor: "unrelated-cursor",
      }).success,
    ).toBe(false);
  });

  it("uses the normalized default page limit", () => {
    const defaultSchema = responseSchema(
      "record.list",
      {},
    );

    const records = Array.from(
      { length: 26 },
      (_, index) => ({
        ...createRecord(),
        id: `relationship-${index}`,
      }),
    );

    expect(
      defaultSchema.safeParse({
        records: records.slice(0, 25),
        nextCursor: null,
      }).success,
    ).toBe(true);

    expect(
      defaultSchema.safeParse({
        records,
        nextCursor: null,
      }).success,
    ).toBe(false);
  });
});
