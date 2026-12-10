import { Timestamp } from "firebase-admin/firestore";
import { z } from "zod";

import { getFirebaseAdminFirestore } from "@/lib/firebase/admin";
import { requireAuthenticatedUser, ServerAuthenticationError } from "@/lib/firebase/serverAuth";
import {
  introducesRetiredLibraryLink,
  scheduleLibraryApprovalRequestSchema,
  scheduleLibraryLists,
} from "@/lib/validation/scheduleLibraryWrites";

export const runtime = "nodejs";

const maxBytes = 520 * 1024;

async function readBody(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) throw new SyntaxError();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0;
  let body = "";
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) return JSON.parse(body + decoder.decode()) as unknown;
      size += chunk.value.byteLength;
      if (size > maxBytes) throw new RangeError();
      body += decoder.decode(chunk.value, { stream: true });
    }
  } catch (error) {
    void reader.cancel().catch(() => {});
    if (error instanceof TypeError) throw new SyntaxError();
    throw error;
  } finally {
    reader.releaseLock();
  }
}

function reply(status: number, message?: string) {
  return Response.json({ message }, { status, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  try {
    const uid = await requireAuthenticatedUser(request);
    const input = scheduleLibraryApprovalRequestSchema.parse(await readBody(request));
    const { collection, id } = input;
    const db = getFirebaseAdminFirestore();
    const account = db.collection("users").doc(uid);
    const target = account.collection(collection).doc(id);
    const approval = account.collection("scheduleLibraryValidationRecords").doc();

    const approved = await db.runTransaction(async (transaction) => {
      const current = (await transaction.get(target)).data();
      const previous = current ? scheduleLibraryApprovalRequestSchema.parse({
        collection, id, lists: scheduleLibraryLists(collection, current),
      }) : undefined;
      if (introducesRetiredLibraryLink(input, previous)) return false;

      // Bind the approval to the existing document version and the exact lists.
      // Rules still evaluate the eventual client write and its structural revision.
      transaction.create(approval, {
        collection,
        id,
        baseUpdatedAt: current?.updatedAt ?? null,
        lists: input.lists,
        expiresAt: Timestamp.fromMillis(Date.now() + 2 * 60 * 1000),
      });
      return true;
    });

    if (!approved) return reply(422, "Library is no longer available for new links.");
    return Response.json({ libraryValidationId: approval.id }, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    if (error instanceof ServerAuthenticationError) return reply(401, error.message);
    if (error instanceof RangeError) return reply(413, "The Schedule record is too large.");
    if (error instanceof SyntaxError || error instanceof z.ZodError) return reply(400, "Invalid Schedule activity data.");
    console.error("Schedule activity validation failed", error);
    return reply(500, "Unable to validate Schedule links.");
  }
}
