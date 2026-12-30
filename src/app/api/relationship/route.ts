import { NextResponse } from "next/server";

import {
  requireAuthenticatedUser,
} from "@/lib/firebase/serverAuth";

import {
  executeRelationshipOperation,
} from "@/features/relationship/server/api/executeRelationshipOperation";

import {
  readRelationshipRequest,
} from "@/features/relationship/server/api/readRelationshipRequest";

import {
  mapRelationshipApiError,
} from "@/features/relationship/server/api/relationshipApiErrors";

export const runtime = "nodejs";

export const dynamic = "force-dynamic";

const responseHeaders = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
};

export async function POST(
  request: Request,
): Promise<Response> {
  try {
    const actorUserId =
      await requireAuthenticatedUser(request);

    const input =
      await readRelationshipRequest(request);

    const data =
      await executeRelationshipOperation(
        actorUserId,
        input,
      );

    return NextResponse.json(
      {
        ok: true,
        data,
      },
      {
        status: 200,
        headers: responseHeaders,
      },
    );
  } catch (error) {
    const mapped = mapRelationshipApiError(error);

    return NextResponse.json(
      mapped.body,
      {
        status: mapped.status,
        headers: responseHeaders,
      },
    );
  }
}
