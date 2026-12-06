/**
 * Indicates that a habit record violates an identity,
 * ownership, or historical consistency requirement.
 *
 * An integrity error does not automatically indicate
 * a recoverable concurrency conflict.
 */
export class HabitRecordIntegrityError extends Error {
  constructor(message: string) {
    super(message);

    this.name = "HabitRecordIntegrityError";
  }
}