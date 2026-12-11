import type {
  GrowthErrorCode,
  GrowthFieldError,
} from "@/types/growth/errors";

/**
 * Internal domain error.
 *
 * The API boundary must translate errors into approved
 * public messages rather than expose arbitrary exceptions.
 */
export class GrowthDomainError extends Error {
  readonly code: GrowthErrorCode;

  readonly fieldErrors?: readonly GrowthFieldError[];

  constructor(
    code: GrowthErrorCode,
    message: string,
    fieldErrors?: readonly GrowthFieldError[],
  ) {
    super(message);

    this.name = "GrowthDomainError";
    this.code = code;
    this.fieldErrors = fieldErrors;
  }
}
