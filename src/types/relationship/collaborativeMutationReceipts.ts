import type {
  CollaborativeMutationResult,
} from "./collaboration";

export interface CollaborativeMutationReceipt {
  readonly id: string;
  readonly mutationId: string;
  readonly actorUserId: string;
  readonly ownerUserId: string;
  readonly connectionId: string;
  readonly grantId: string;
  readonly grantRevision: number;

  readonly requestFingerprint: string;

  readonly result:
    CollaborativeMutationResult;

  readonly createdAt: string;
}
