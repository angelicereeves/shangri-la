import { NextResponse } from "next/server";

import {
  requireAuthenticatedUser,
} from "@/lib/firebase/serverAuth";

import {
  executeNotificationOperation,
} from "@/features/notifications/server/executeNotificationOperation";

import {
  readNotificationRequest,
} from "@/features/notifications/server/readNotificationRequest";

import {
  mapNotificationApiError,
} from "@/features/notifications/server/notificationApiErrors";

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
      await requireAuthenticatedUser(
        request,
      );

    const input =
      await readNotificationRequest(
        request,
      );

    const data =
      await executeNotificationOperation(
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
    const mapped =
      mapNotificationApiError(error);

    return NextResponse.json(
      mapped.body,
      {
        status: mapped.status,
        headers: responseHeaders,
      },
    );
  }
}
