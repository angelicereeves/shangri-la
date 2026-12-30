import type {
  RelationshipApiRequestInput,
  RelationshipApiRequest,
  RelationshipApiOperation,
} from "@/lib/validation/relationship/api";

export type {
  RelationshipApiRequestInput,
  RelationshipApiRequest,
  RelationshipApiOperation,
};

export type RelationshipApiErrorCode =
  | "UNAUTHENTICATED"
  | "ACCOUNT_UNAVAILABLE"
  | "EMAIL_VERIFICATION_REQUIRED"
  | "VALIDATION_FAILED"
  | "PERMISSION_DENIED"
  | "NOT_FOUND"
  | "CONFLICT"
  | "SELF_CONNECTION"
  | "REQUEST_TOO_LARGE"
  | "RATE_LIMITED"
  | "TEMPORARILY_UNAVAILABLE"
  | "INTERNAL_ERROR";

export interface RelationshipApiSuccess<T> {
  readonly ok: true;
  readonly data: T;
}

export interface RelationshipApiFailure {
  readonly ok: false;
  readonly error: {
    readonly code: RelationshipApiErrorCode;
    readonly message: string;
  };
}

export type RelationshipApiResponse<T> =
  | RelationshipApiSuccess<T>
  | RelationshipApiFailure;
