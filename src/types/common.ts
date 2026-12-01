export type EntityId = string;

export type UserId = string;

/**
 * Calendar date formatted as YYYY-MM-DD.
 * Represents a date in the user's selected timezone.
 */
export type DateKey = string;

/**
 * Local time formatted as HH:mm using a 24-hour clock.
 */
export type TimeString = string;

/**
 * ISO 8601 timestamp representing an absolute moment.
 */
export type ISODateTime = string;

export type DayOfWeek =
  | "monday"
  | "tuesday"
  | "wednesday"
  | "thursday"
  | "friday"
  | "saturday"
  | "sunday";

export type ActivityStatus =
  | "pending"
  | "in-progress"
  | "completed"
  | "partially-completed"
  | "skipped"
  | "cancelled";

export type Priority =
  | "low"
  | "medium"
  | "high";

export type Difficulty =
  | "very-easy"
  | "easy"
  | "moderate"
  | "challenging"
  | "very-challenging";

export type Rating = 1 | 2 | 3 | 4 | 5;

export type DetailedRating =
  | 1
  | 2
  | 3
  | 4
  | 5
  | 6
  | 7
  | 8
  | 9
  | 10;

export type MeasurementSystem =
  | "metric"
  | "imperial";

export type TimeFormat =
  | "12-hour"
  | "24-hour";

export type Visibility =
  | "private"
  | "shared";

export interface BaseEntity {
  id: EntityId;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface ArchivableEntity extends BaseEntity {
  archivedAt?: ISODateTime;
}

export interface DateRange {
  startDate: DateKey;
  endDate: DateKey;
}