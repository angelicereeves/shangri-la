/* =========================================================
   Habit Consistency Metadata

   Persistent account-level generation used to detect
   permanent habit deletion operations during retrieval.
========================================================= */

export interface HabitConsistencyMetadata {
  deletionGeneration: number;
}