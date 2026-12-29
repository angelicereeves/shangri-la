import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

import {
  createGrowthProtectedFieldValidator,
} from "./growthProtectedFields";

const PROTECTED =
  "Collaborative Growth mutation modified a protected field.";

function storedSkill(): Record<string, unknown> {
  return {
    id: "skill-a",
    userId: "owner-a",
    schemaVersion: 1,
    version: 1,
    title: "JavaScript",
    normalizedTitle: "javascript",
    description: "Original description",
    favorite: false,
    currentProficiency: 2,
    targetProficiency: 4,
    currentAssessmentId: "assessment-a",
    organization: {
      domainId: "domain-a",
      categoryId: "category-a",
    },
    tagIds: ["tag-a"],
    dependencyIds: ["skill-b"],
    createdAt: "2026-12-28T10:00:00.000Z",
    updatedAt: "2026-12-28T10:00:00.000Z",
  };
}

function fixture() {
  return createGrowthProtectedFieldValidator({
    editableFields: [
      "title",
      "description",
    ],
    derivedFields: [
      "normalizedTitle",
    ],
    metadataFields: [
      "version",
      "updatedAt",
    ],
  });
}

describe("Growth protected-field enforcement", () => {
  it("accepts an unchanged document", () => {
    const validate = fixture();
    const stored = storedSkill();

    expect(
      validate(stored, structuredClone(stored)),
    ).toEqual({
      changedFields: [],
      editableChanges: [],
      derivedChanges: [],
      metadataChanges: [],
    });
  });

  it("classifies editable, derived and metadata changes", () => {
    const validate = fixture();
    const stored = storedSkill();

    expect(
      validate(stored, {
        ...stored,
        title: "TypeScript",
        normalizedTitle: "typescript",
        version: 2,
        updatedAt: "2026-12-29T10:00:00.000Z",
      }),
    ).toEqual({
      changedFields: [
        "normalizedTitle",
        "title",
        "updatedAt",
        "version",
      ],
      editableChanges: ["title"],
      derivedChanges: ["normalizedTitle"],
      metadataChanges: [
        "updatedAt",
        "version",
      ],
    });
  });

  it("allows description changes", () => {
    const validate = fixture();
    const stored = storedSkill();

    expect(
      validate(stored, {
        ...stored,
        description: "Updated description",
      }).editableChanges,
    ).toEqual(["description"]);
  });

  it("allows removing an optional editable field", () => {
    const validate = fixture();
    const stored = storedSkill();
    const proposed = structuredClone(stored);

    delete proposed.description;

    expect(
      validate(stored, proposed).editableChanges,
    ).toEqual(["description"]);
  });

  it("allows introducing an optional editable field", () => {
    const validate = fixture();
    const stored = storedSkill();

    delete stored.description;

    expect(
      validate(stored, {
        ...stored,
        description: "New description",
      }).editableChanges,
    ).toEqual(["description"]);
  });

  it.each([
    ["id", "skill-b"],
    ["userId", "owner-b"],
    ["schemaVersion", 2],
    ["createdAt", "2026-12-29T10:00:00.000Z"],
    ["archivedAt", "2026-12-29T10:00:00.000Z"],
    ["favorite", true],
    ["currentProficiency", 5],
    ["targetProficiency", 5],
    ["currentAssessmentId", "assessment-b"],
    ["tagIds", ["tag-b"]],
    ["dependencyIds", ["skill-c"]],
    ["organization", { domainId: "domain-b" }],
  ])(
    "rejects changes to protected field %s",
    (field, value) => {
      const validate = fixture();
      const stored = storedSkill();

      expect(() =>
        validate(stored, {
          ...stored,
          [field]: value,
        }),
      ).toThrow(PROTECTED);
    },
  );

  it.each([
    "id",
    "userId",
    "schemaVersion",
    "createdAt",
    "favorite",
    "organization",
    "tagIds",
    "dependencyIds",
    "currentProficiency",
    "targetProficiency",
    "currentAssessmentId",
  ])(
    "rejects removal of protected field %s",
    (field) => {
      const validate = fixture();
      const stored = storedSkill();
      const proposed = structuredClone(stored);

      delete proposed[field];

      expect(() =>
        validate(stored, proposed),
      ).toThrow(PROTECTED);
    },
  );

  it("rejects removal of an existing archive timestamp", () => {
    const validate = fixture();

    const stored = {
      ...storedSkill(),
      archivedAt: "2026-12-28T11:00:00.000Z",
    };

    const proposed: Record<string, unknown> =
      structuredClone(stored);

    delete proposed.archivedAt;

    expect(() =>
      validate(stored, proposed),
    ).toThrow(PROTECTED);
  });

  it("rejects unexpected new fields", () => {
    const validate = fixture();
    const stored = storedSkill();

    expect(() =>
      validate(stored, {
        ...stored,
        privateNotes: "Unexpected content",
      }),
    ).toThrow(PROTECTED);
  });

  it("rejects removal of unknown existing fields", () => {
    const validate = fixture();

    const stored = {
      ...storedSkill(),
      futureProtectedField: "preserve me",
    };

    const proposed: Record<string, unknown> =
      structuredClone(stored);

    delete proposed.futureProtectedField;

    expect(() =>
      validate(stored, proposed),
    ).toThrow(PROTECTED);
  });

  it("preserves unknown fields when unchanged", () => {
    const validate = fixture();

    const stored = {
      ...storedSkill(),
      futureProtectedField: {
        value: "preserve me",
      },
    };

    expect(
      validate(stored, {
        ...structuredClone(stored),
        title: "Updated title",
      }).editableChanges,
    ).toEqual(["title"]);
  });

  it("rejects nested protected object modifications", () => {
    const validate = fixture();
    const stored = storedSkill();
    const proposed = structuredClone(stored);

    const organization =
      proposed.organization as Record<string, unknown>;

    organization.categoryId = "category-b";

    expect(() =>
      validate(stored, proposed),
    ).toThrow(PROTECTED);
  });

  it("rejects nested protected object additions", () => {
    const validate = fixture();
    const stored = storedSkill();
    const proposed = structuredClone(stored);

    const organization =
      proposed.organization as Record<string, unknown>;

    organization.subcategoryId = "subcategory-a";

    expect(() =>
      validate(stored, proposed),
    ).toThrow(PROTECTED);
  });

  it("rejects nested protected object removals", () => {
    const validate = fixture();
    const stored = storedSkill();
    const proposed = structuredClone(stored);

    const organization =
      proposed.organization as Record<string, unknown>;

    delete organization.categoryId;

    expect(() =>
      validate(stored, proposed),
    ).toThrow(PROTECTED);
  });

  it("rejects protected array additions", () => {
    const validate = fixture();
    const stored = storedSkill();
    const proposed = structuredClone(stored);

    (proposed.tagIds as string[]).push("tag-b");

    expect(() =>
      validate(stored, proposed),
    ).toThrow(PROTECTED);
  });

  it("rejects protected array reordering", () => {
    const validate = fixture();

    const stored = {
      ...storedSkill(),
      tagIds: ["tag-a", "tag-b"],
    };

    expect(() =>
      validate(stored, {
        ...stored,
        tagIds: ["tag-b", "tag-a"],
      }),
    ).toThrow(PROTECTED);
  });

  it("rejects protected field changes alongside permitted changes", () => {
    const validate = fixture();
    const stored = storedSkill();

    expect(() =>
      validate(stored, {
        ...stored,
        title: "Allowed title",
        normalizedTitle: "allowed title",
        version: 2,
        favorite: true,
      }),
    ).toThrow(PROTECTED);
  });

  it("distinguishes missing fields from explicit undefined", () => {
    const validate = fixture();
    const stored = storedSkill();

    delete stored.currentAssessmentId;

    expect(() =>
      validate(stored, {
        ...stored,
        currentAssessmentId: undefined,
      }),
    ).toThrow(PROTECTED);
  });

  it("does not mutate either input document", () => {
    const validate = fixture();
    const stored = storedSkill();

    const proposed = {
      ...structuredClone(stored),
      title: "Updated title",
    };

    const originalStored = structuredClone(stored);
    const originalProposed = structuredClone(proposed);

    validate(stored, proposed);

    expect(stored).toEqual(originalStored);
    expect(proposed).toEqual(originalProposed);
  });

  it("returns immutable change classifications", () => {
    const validate = fixture();
    const stored = storedSkill();

    const result = validate(stored, {
      ...stored,
      title: "Updated title",
    });

    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.changedFields)).toBe(true);
    expect(Object.isFrozen(result.editableChanges)).toBe(true);
    expect(Object.isFrozen(result.derivedChanges)).toBe(true);
    expect(Object.isFrozen(result.metadataChanges)).toBe(true);
  });
});

describe("Growth protected-field policy construction", () => {
  it.each([
    "id",
    "userId",
    "schemaVersion",
    "createdAt",
    "archivedAt",
  ])(
    "cannot authorize protected identity or lifecycle field %s",
    (field) => {
      expect(() =>
        createGrowthProtectedFieldValidator({
          editableFields: [field],
          derivedFields: [],
          metadataFields: [],
        }),
      ).toThrow(
        "Protected Growth identity or lifecycle field cannot be authorized.",
      );
    },
  );

  it.each([
    "version",
    "updatedAt",
  ])(
    "cannot authorize controlled metadata as editable field %s",
    (field) => {
      expect(() =>
        createGrowthProtectedFieldValidator({
          editableFields: [field],
          derivedFields: [],
          metadataFields: [],
        }),
      ).toThrow(
        "Controlled Growth metadata requires a metadata permission.",
      );
    },
  );

  it("rejects arbitrary metadata permissions", () => {
    expect(() =>
      createGrowthProtectedFieldValidator({
        editableFields: [],
        derivedFields: [],
        metadataFields: ["favorite"],
      }),
    ).toThrow(
      "Invalid collaborative Growth metadata permission.",
    );
  });

  it("rejects duplicate editable permissions", () => {
    expect(() =>
      createGrowthProtectedFieldValidator({
        editableFields: ["title", "title"],
        derivedFields: [],
        metadataFields: [],
      }),
    ).toThrow(
      "Duplicate collaborative Growth field permission.",
    );
  });

  it("rejects overlapping permission classifications", () => {
    expect(() =>
      createGrowthProtectedFieldValidator({
        editableFields: ["title"],
        derivedFields: ["title"],
        metadataFields: [],
      }),
    ).toThrow(
      "Duplicate collaborative Growth field permission.",
    );
  });

  it.each([
    "",
    " title",
    "title ",
    "organization.domainId",
    "__proto__",
    "prototype",
    "constructor",
  ])(
    "rejects invalid permission name %s",
    (field) => {
      expect(() =>
        createGrowthProtectedFieldValidator({
          editableFields: [field],
          derivedFields: [],
          metadataFields: [],
        }),
      ).toThrow(
        "Invalid collaborative Growth field policy.",
      );
    },
  );

  it("denies every change with an empty policy", () => {
    const validate =
      createGrowthProtectedFieldValidator({
        editableFields: [],
        derivedFields: [],
        metadataFields: [],
      });

    const stored = storedSkill();

    expect(() =>
      validate(stored, {
        ...stored,
        title: "Updated title",
      }),
    ).toThrow(PROTECTED);
  });

  it("does not allow later policy mutation to expand permissions", () => {
    const editableFields = ["title"];

    const validate =
      createGrowthProtectedFieldValidator({
        editableFields,
        derivedFields: [],
        metadataFields: [],
      });

    editableFields.push("favorite");

    const stored = storedSkill();

    expect(() =>
      validate(stored, {
        ...stored,
        favorite: true,
      }),
    ).toThrow(PROTECTED);
  });
});

describe("Growth protected-field document validation", () => {
  it.each([
    null,
    undefined,
    [],
    "invalid",
    42,
    new Date(),
  ])(
    "rejects invalid document inputs",
    (value) => {
      const validate = fixture();

      expect(() =>
        validate(
          value as unknown as Record<string, unknown>,
          storedSkill(),
        ),
      ).toThrow(
        "Invalid Growth document for protected-field comparison.",
      );
    },
  );

  it("rejects accessor properties without invoking them", () => {
    const validate = fixture();
    const stored = storedSkill();
    const getter = vi.fn(() => "hidden value");

    const proposed = { ...stored };

    Object.defineProperty(proposed, "title", {
      enumerable: true,
      get: getter,
    });

    expect(() =>
      validate(stored, proposed),
    ).toThrow(
      "Invalid Growth document field descriptor.",
    );

    expect(getter).not.toHaveBeenCalled();
  });

  it("rejects non-enumerable properties", () => {
    const validate = fixture();
    const stored = storedSkill();
    const proposed = { ...stored };

    Object.defineProperty(proposed, "hidden", {
      enumerable: false,
      value: true,
    });

    expect(() =>
      validate(stored, proposed),
    ).toThrow(
      "Invalid Growth document field descriptor.",
    );
  });

  it("rejects symbol properties", () => {
    const validate = fixture();
    const stored = storedSkill();

    const proposed = {
      ...stored,
      [Symbol("hidden")]: true,
    };

    expect(() =>
      validate(stored, proposed),
    ).toThrow(
      "Invalid Growth document field.",
    );
  });

  it("rejects documents with custom prototypes", () => {
    const validate = fixture();
    const stored = storedSkill();

    const proposed = Object.assign(
      Object.create({ inherited: true }),
      stored,
    );

    expect(() =>
      validate(stored, proposed),
    ).toThrow(
      "Invalid Growth document for protected-field comparison.",
    );
  });

  it("rejects unsafe own property names", () => {
    const validate = fixture();
    const stored = storedSkill();

    const proposed = JSON.parse(
      '{"__proto__":{"unexpected":true}}',
    ) as Record<string, unknown>;

    expect(() =>
      validate(stored, proposed),
    ).toThrow(
      "Invalid collaborative Growth field policy.",
    );
  });
});
