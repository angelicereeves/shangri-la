import { z } from "zod";

import { SCHEDULE_LIMITS } from "@/config/schedule";
import {
  dailyActivityRecordSchema,
  removedDailyActivitiesSchema,
  scheduleActivityOverrideSchema,
  scheduleActivitySchema,
  scheduleDateKeySchema,
  scheduleEntityIdSchema,
} from "@/lib/validation/schedule";

const approvalSchemas = {
  scheduleTemplates: z.strictObject({
    activities: z.array(scheduleActivitySchema).max(SCHEDULE_LIMITS.activitiesPerTemplate)
      .refine((activities) => new Set(activities.map(({ id }) => id)).size === activities.length),
  }),
  scheduleOverrides: z.strictObject({
    addedActivities: z.array(scheduleActivitySchema).max(SCHEDULE_LIMITS.activitiesPerDay),
    customActivities: z.array(scheduleActivitySchema).max(SCHEDULE_LIMITS.activitiesPerDay),
    activityOverrides: z.array(scheduleActivityOverrideSchema).max(SCHEDULE_LIMITS.activitiesPerDay),
  }),
  dailyRecords: z.strictObject({
    activities: z.array(dailyActivityRecordSchema).max(SCHEDULE_LIMITS.activitiesPerDay),
    removedActivities: removedDailyActivitiesSchema,
  }),
};

export const scheduleLibraryApprovalRequestSchema = z.discriminatedUnion("collection", [
  z.strictObject({ collection: z.literal("scheduleTemplates"), id: scheduleEntityIdSchema, lists: approvalSchemas.scheduleTemplates }),
  z.strictObject({ collection: z.literal("scheduleOverrides"), id: scheduleDateKeySchema, lists: approvalSchemas.scheduleOverrides }),
  z.strictObject({ collection: z.literal("dailyRecords"), id: scheduleDateKeySchema, lists: approvalSchemas.dailyRecords }),
]);

export type ScheduleLibraryApprovalRequest = z.infer<typeof scheduleLibraryApprovalRequestSchema>;
type ScheduleLibraryCollection = ScheduleLibraryApprovalRequest["collection"];

export function scheduleLibraryLists(collection: ScheduleLibraryCollection, record: object = {}) {
  return Object.fromEntries(
    Object.keys(approvalSchemas[collection].shape).map((field) => [field, Object.getOwnPropertyDescriptor(record, field)?.value ?? []])
  );
}

export function scheduleRecordWithoutApproval<T extends { libraryValidationId?: unknown }>(record: T): T {
  const clean = { ...record };
  delete clean.libraryValidationId;
  return clean;
}

type ActivityLink = NonNullable<z.infer<typeof scheduleActivitySchema>["link"]>;
type DailyLists = z.infer<typeof approvalSchemas.dailyRecords>;

function sameLink(first: ActivityLink, second: ActivityLink) {
  return first.entityId === second.entityId && first.entityType === second.entityType &&
    first.autoComplete === second.autoComplete;
}

function dailyRows(lists: DailyLists) {
  return [
    ...lists.activities.map(({ activity }) => activity),
    ...lists.removedActivities.map(({ record: { activity } }) => activity),
  ];
}

function introducesDailyLibraryLink(date: string, lists: DailyLists, previous?: DailyLists) {
  const next = dailyRows(lists);
  const old = previous ? dailyRows(previous) : [];
  const nextOccurrences = new Set(next.map(({ occurrenceId }) => occurrenceId));
  const retained = new Set<string>();

  return next.some((activity) => {
    const { id, link, occurrenceId, sourceActivityId, sourceTemplateId } = activity;
    if (link?.feature !== "library") return false;

    const original = old.find((prior) => {
      if (prior.link?.feature !== "library" || !sameLink(prior.link, link) ||
          retained.has(prior.occurrenceId) || prior.id !== id) return false;
      if (prior.occurrenceId === occurrenceId) return true;

      // A recurring split changes the template-based occurrence ID for the
      // same source activity on this date. Consume its previous row once.
      return sourceActivityId === id && prior.sourceActivityId === id &&
        sourceTemplateId !== undefined && prior.sourceTemplateId !== undefined &&
        !nextOccurrences.has(prior.occurrenceId) &&
        prior.occurrenceId === encodeURIComponent(JSON.stringify([date, prior.sourceTemplateId, id])) &&
        occurrenceId === encodeURIComponent(JSON.stringify([date, sourceTemplateId, id]));
    });

    if (!original) return true;
    retained.add(original.occurrenceId);
    return false;
  });
}

function libraryLinks(request: Exclude<ScheduleLibraryApprovalRequest, { collection: "dailyRecords" }>) {
  function links(items: readonly { id: string; link?: ActivityLink }[], scope: string) {
    return items.flatMap(({ id, link }) => link?.feature === "library" ? [{ scope, id, link }] : []);
  }

  if (request.collection === "scheduleTemplates") return links(request.lists.activities, "template");

  return [
    ...links(request.lists.addedActivities, "added"),
    ...links(request.lists.customActivities, "custom"),
    ...links(request.lists.activityOverrides.map(({ activityId, changes }) => ({
      id: activityId, link: changes?.link,
    })), "override"),
  ];
}

export function introducesRetiredLibraryLink(next: ScheduleLibraryApprovalRequest, previous?: ScheduleLibraryApprovalRequest) {
  if (next.collection === "dailyRecords") {
    return introducesDailyLibraryLink(next.id, next.lists,
      previous?.collection === "dailyRecords" ? previous.lists : undefined);
  }

  const priorLinks = previous && previous.collection !== "dailyRecords" ? libraryLinks(previous) : [];
  const seen = new Set<string>();
  return libraryLinks(next).some(({ scope, id, link }) => {
    const key = JSON.stringify([scope, id]);
    if (seen.has(key)) return true;
    seen.add(key);
    return !priorLinks.some((prior) =>
      prior.scope === scope && prior.id === id && sameLink(prior.link, link)
    );
  });
}
