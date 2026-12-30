import "server-only";

import type {
  DocumentSnapshot,
  Transaction,
} from "firebase-admin/firestore";

import { z } from "zod";

import {
  COLLECTIONS,
} from "@/config/database";

import {
  getFirebaseAdminFirestore,
} from "@/lib/firebase/admin";

import {
  scheduleRecordWithoutApproval,
} from "@/lib/validation/scheduleLibraryWrites";

import {
  scheduleTemplateSchema,
  scheduleAssignmentSchema,
  dailyScheduleRecordSchema,
} from "@/lib/validation/schedule";

import {
  relationshipResourceReferenceSchema,
} from "@/lib/validation/relationship/resources";

import {
  SCHEDULE_RESOURCE_DEFINITIONS,
} from "../../../shared/resources/scheduleResourceDefinitions";

import type {
  ResourceDefinition,
  RelationshipResourceReference,
  RelationshipResourceSummary,
} from "@/types/relationship/resources";

import type {
  SharedResourceValue,
} from "@/types/relationship/sharedResources";

import type {
  RelationshipResourceAdapter,
} from "../resourceAdapter";

import {
  validateAdapterSummary,
} from "../adapterIntegrity";

import {
  validateSharedResourceContent,
} from "../sharedContentIntegrity";

import {
  readOwnedResourceData,
  resourceIntegrityFailure,
  discoverUncategorizedResources,
} from "./adapterUtilities";

import {
  readTemplateDependencies,
} from "../../collaboration/schedule/scheduleDependencies";

import {
  readScheduleOwnerDate,
} from "../../collaboration/schedule/scheduleOwnerDate";

import {
  RelationshipDomainError,
} from "../../../shared/relationshipError";

import {
  projectScheduleTemplate,
  projectScheduleAssignment,
  projectDailyScheduleRecord,
} from "./scheduleProjections";

interface ScheduleStoredResource {
  id: string;
  userId: string;
  updatedAt: string;
}

interface ScheduleAdapterConfiguration<
  T extends ScheduleStoredResource,
> {
  definition: ResourceDefinition;
  collectionName: string;
  schema: z.ZodType<T>;

  removeApprovalMetadata?: boolean;

  title: (resource: T) => string;

  description?: (
    resource: T,
  ) => string | null;

  archived?: (
    resource: T,
  ) => boolean;

  project: (
    resource: T,
    transaction: Transaction,
  ) =>
    | Record<string, SharedResourceValue>
    | Promise<Record<string, SharedResourceValue>>;
}

function createScheduleAdapter<
  T extends ScheduleStoredResource,
>(
  configuration: ScheduleAdapterConfiguration<T>,
): RelationshipResourceAdapter {
  const { definition } = configuration;

  function collection(ownerUserId: string) {
    return getFirebaseAdminFirestore()
      .collection(COLLECTIONS.USERS)
      .doc(ownerUserId)
      .collection(configuration.collectionName);
  }

  function reference(
    ownerUserId: string,
    resourceId: string,
  ): RelationshipResourceReference {
    return relationshipResourceReferenceSchema.parse({
      module: definition.module,
      resourceType: definition.resourceType,
      ownerUserId,
      resourceId,
    });
  }

  function deserialize(
    snapshot: DocumentSnapshot,
    ownerUserId: string,
  ): T | null {
    const data = readOwnedResourceData(
      snapshot,
      ownerUserId,
    );

    if (data === null) {
      return null;
    }

    const candidate =
      configuration.removeApprovalMetadata
        ? scheduleRecordWithoutApproval(data)
        : data;

    const parsed =
      configuration.schema.safeParse(candidate);

    if (
      !parsed.success ||
      parsed.data.id !== snapshot.id ||
      parsed.data.userId !== ownerUserId
    ) {
      return resourceIntegrityFailure();
    }

    return parsed.data;
  }

  function summarize(
    resource: T,
  ): RelationshipResourceSummary {
    const resourceReference = reference(
      resource.userId,
      resource.id,
    );

    return validateAdapterSummary(
      resourceReference,
      {
        reference: resourceReference,

        title:
          configuration.title(resource),

        description:
          configuration.description?.(resource)
          ?? null,

        categoryId: null,
        categoryLabel: null,

        archived:
          configuration.archived?.(resource)
          ?? false,

        updatedAt: resource.updatedAt,
      },
    );
  }

  function assertReference(
    value: RelationshipResourceReference,
  ): RelationshipResourceReference {
    const validated =
      relationshipResourceReferenceSchema.parse(
        value,
      );

    if (
      validated.module !== definition.module ||
      validated.resourceType !==
        definition.resourceType
    ) {
      return resourceIntegrityFailure();
    }

    return validated;
  }

  return {
    definition,

    async discoverOwnedResources(request) {
      return discoverUncategorizedResources(
        collection(request.ownerUserId),
        request,
        (snapshot) => {
          const resource = deserialize(
            snapshot,
            request.ownerUserId,
          );

          if (resource === null) {
            return resourceIntegrityFailure();
          }

          return summarize(resource);
        },
      );
    },

    async readOwnedSummary(
      transaction,
      resourceReference,
    ) {
      const validated =
        assertReference(resourceReference);

      const snapshot = await transaction.get(
        collection(validated.ownerUserId)
          .doc(validated.resourceId),
      );

      const resource = deserialize(
        snapshot,
        validated.ownerUserId,
      );

      return resource === null
        ? null
        : summarize(resource);
    },

    async readSharedContent(
      transaction,
      resourceReference,
    ) {
      const validated =
        assertReference(resourceReference);

      const snapshot = await transaction.get(
        collection(validated.ownerUserId)
          .doc(validated.resourceId),
      );

      const resource = deserialize(
        snapshot,
        validated.ownerUserId,
      );

      if (resource === null) {
        return null;
      }

      const summary = summarize(resource);

      if (summary.archived) {
        return null;
      }

      return {
        summary,
        content: validateSharedResourceContent(
          await configuration.project(
            resource,
            transaction,
          ),
        ),
      };
    },
  };
}

export const scheduleTemplateAdapter =
  createScheduleAdapter({
    definition:
      SCHEDULE_RESOURCE_DEFINITIONS.template,

    collectionName:
      COLLECTIONS.SCHEDULE_TEMPLATES,

    schema: scheduleTemplateSchema,

    removeApprovalMetadata: true,

    title: (template) => template.name,

    description: (template) =>
      template.description ?? null,

    archived: (template) =>
      template.archived,

    async project(template, transaction) {
      if (
        template.archived ||
        template.version >= Number.MAX_SAFE_INTEGER
      ) {
        return projectScheduleTemplate(template, false);
      }

      const dependencies = await readTemplateDependencies(
        transaction,
        template.userId,
        template.id,
      );

      return projectScheduleTemplate(
        template,
        !dependencies.hasDependencies,
      );
    },
  });

export const scheduleAssignmentAdapter =
  createScheduleAdapter({
    definition:
      SCHEDULE_RESOURCE_DEFINITIONS.assignment,

    collectionName:
      COLLECTIONS.SCHEDULE_ASSIGNMENTS,

    schema: scheduleAssignmentSchema,

    title: (assignment) =>
      assignment.label?.trim() ||
      "Schedule assignment",

    async project(assignment, transaction) {
      let referenceDate: string | null = null;

      try {
        referenceDate = await readScheduleOwnerDate(
          transaction,
          assignment.userId,
          new Date().toISOString(),
        );
      } catch (error) {
        if (
          !(error instanceof RelationshipDomainError) ||
          error.code !== "CONFLICT"
        ) {
          throw error;
        }
      }

      return projectScheduleAssignment(
        assignment,
        referenceDate,
      );
    },
  });

export const dailyScheduleRecordAdapter =
  createScheduleAdapter({
    definition:
      SCHEDULE_RESOURCE_DEFINITIONS.dailyRecord,

    collectionName:
      COLLECTIONS.DAILY_RECORDS,

    schema: dailyScheduleRecordSchema,

    removeApprovalMetadata: true,

    title: (record) =>
      `Schedule — ${record.dateKey}`,

    project: projectDailyScheduleRecord,
  });

export const scheduleResourceAdapters = [
  scheduleTemplateAdapter,
  scheduleAssignmentAdapter,
  dailyScheduleRecordAdapter,
] as const;
