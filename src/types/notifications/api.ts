import type {
  AppNotification,
  NotificationPage,
  NotificationUnreadCount,
} from "./notifications";

import type {
  NotificationListOptions,
  GetNotificationInput,
} from "./retrieval";

import type {
  SetNotificationReadStateInput,
  SetBulkNotificationReadStateInput,
  NotificationReadStateResult,
  BulkNotificationReadStateResult,
  MarkAllNotificationsReadResult,
} from "./mutations";

export interface NotificationOperationMap {
  list: {
    input: NotificationListOptions;
    output: NotificationPage;
  };

  get: {
    input: GetNotificationInput;
    output: AppNotification;
  };

  unreadCount: {
    input: Record<string, never>;
    output: NotificationUnreadCount;
  };

  setReadState: {
    input: SetNotificationReadStateInput;
    output: NotificationReadStateResult;
  };

  setBulkReadState: {
    input: SetBulkNotificationReadStateInput;
    output: BulkNotificationReadStateResult;
  };

  markAllRead: {
    input: {
      cutoff?: string;
    };

    output: MarkAllNotificationsReadResult;
  };
}

export type NotificationOperation =
  keyof NotificationOperationMap;

export type NotificationApiRequest = {
  [Operation in NotificationOperation]: {
    operation: Operation;
    input: NotificationOperationMap[Operation]["input"];
  };
}[NotificationOperation];

export type NotificationOperationResult<
  Operation extends NotificationOperation,
> = NotificationOperationMap[Operation]["output"];

export type NotificationApiErrorCode =
  | "UNAUTHENTICATED"
  | "ACCOUNT_UNAVAILABLE"
  | "VALIDATION_FAILED"
  | "PERMISSION_DENIED"
  | "NOT_FOUND"
  | "CONFLICT"
  | "RATE_LIMITED"
  | "REQUEST_TOO_LARGE"
  | "TEMPORARILY_UNAVAILABLE"
  | "INTERNAL_ERROR";

export interface NotificationApiSuccess<T> {
  readonly ok: true;
  readonly data: T;
}

export interface NotificationApiFailure {
  readonly ok: false;

  readonly error: {
    readonly code: NotificationApiErrorCode;
    readonly message: string;
  };
}

export type NotificationApiResponse<T> =
  | NotificationApiSuccess<T>
  | NotificationApiFailure;
