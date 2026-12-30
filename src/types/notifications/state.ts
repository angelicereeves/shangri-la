import type {
  AppNotification,
} from "./notifications";

export type NotificationLoadingStatus =
  | "idle"
  | "loading"
  | "ready"
  | "error";

export interface NotificationState {
  readonly accountId: string | null;

  readonly items: readonly AppNotification[];

  readonly unreadCount: number;

  readonly nextCursor: string | null;

  readonly status: NotificationLoadingStatus;

  readonly refreshing: boolean;

  readonly loadingMore: boolean;

  readonly mutating: boolean;

  readonly error: string | null;

  readonly lastRefreshedAt: string | null;
}

export interface NotificationMarkAllResult {
  readonly changedCount: number;
  readonly complete: boolean;
  readonly cutoff: string | null;
}
