import { auth } from "@/lib/firebase/client";
import { scheduleLibraryLists, type ScheduleLibraryApprovalRequest } from "@/lib/validation/scheduleLibraryWrites";
import { areScheduleEditValuesEqual } from "@/features/schedule/utils/scheduleEditFingerprint";

export async function approveScheduleLibraryWrite(
  uid: string,
  collection: ScheduleLibraryApprovalRequest["collection"],
  id: string,
  next: object,
  previous?: object
) {
  const lists = scheduleLibraryLists(collection, next);
  if (previous && areScheduleEditValuesEqual(lists, scheduleLibraryLists(collection, previous))) return {};

  const user = auth.currentUser;
  if (!user || user.uid !== uid) throw new Error("Sign in again before saving this Schedule change.");
  const token = await user.getIdToken();
  if (auth.currentUser !== user) throw new Error("Your session changed before this Schedule change was saved.");

  const path = "/api/schedule/library-validation";
  const url = typeof window === "undefined" && process.env.SCHEDULE_TEST_API_URL
    ? new URL(path, process.env.SCHEDULE_TEST_API_URL).href
    : path;
  const response = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ collection, id, lists }),
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.message ?? "Unable to validate Schedule links.");
  }

  if (auth.currentUser !== user) throw new Error("Your session changed before this Schedule change was saved.");
  const { libraryValidationId } = await response.json();
  if (typeof libraryValidationId !== "string") throw new Error("Invalid Schedule validation response.");
  return { libraryValidationId };
}
