import { getHabitDeletionGeneration } from "@/services/habitConsistencyService";
import { throwIfRequestCancelled } from "@/lib/utils/requestCancellation";

const MAX_ATTEMPTS = 3;

export async function withStableHabitDeletionGeneration<T>(
  userId: string,
  signal: AbortSignal,
  load: () => Promise<T>
): Promise<T> {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    throwIfRequestCancelled(signal);
    const generation = await getHabitDeletionGeneration(userId, { signal });
    throwIfRequestCancelled(signal);

    let result: T;
    try {
      result = await load();
    } catch (error) {
      throwIfRequestCancelled(signal);
      const current = await getHabitDeletionGeneration(userId, { signal });
      throwIfRequestCancelled(signal);
      if (current === generation) throw error;
      continue;
    }

    throwIfRequestCancelled(signal);
    const current = await getHabitDeletionGeneration(userId, { signal });
    throwIfRequestCancelled(signal);
    if (current === generation) return result;
  }

  throw new Error("Habits changed during retrieval. Please try again.");
}
