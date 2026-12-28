import type {
  NotificationApiErrorCode,
} from "@/types/notifications/api";

export type NotificationClientErrorCode =
  | NotificationApiErrorCode
  | "NETWORK_ERROR"
  | "INVALID_RESPONSE"
  | "REQUEST_ABORTED";

export class NotificationClientError extends Error {
  constructor(
    public readonly code: NotificationClientErrorCode,
    message: string,
    public readonly status: number | null = null,
  ) {
    super(message);

    this.name = "NotificationClientError";
  }
}
