import type {
  RelationshipErrorCode,
} from "@/types/relationship/errors";

export class RelationshipDomainError extends Error {
  constructor(
    public readonly code: RelationshipErrorCode,
    message: string = code,
  ) {
    super(message);
    this.name = "RelationshipDomainError";
  }
}
