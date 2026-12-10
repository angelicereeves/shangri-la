import { z, ZodError } from "zod";
import { requireAuthenticatedUser, ServerAuthenticationError } from "@/lib/firebase/serverAuth";
import { getFirebaseAdminFirestore } from "@/lib/firebase/admin";
import { decodeGoalOperation } from "@/lib/firebase/goalOperationPayload";
import { GoalConflictError, GoalNotFoundError, GoalOperationError } from "@/services/goalService";
import { GoalOrganizationNotFoundError } from "@/services/goalOrganizationService";
import { GoalPersonalWritingNotFoundError, GoalProgressLinkError } from "@/services/goalPersonalWritingService";
import { GoalAssociationReferenceError } from "@/services/goalAssociationValidation";
import { GoalOccurrenceUnavailableError } from "@/services/goalRecurringOccurrenceService";
import { GoalRecurringDefinitionNotFoundError } from "@/services/goalRecurringDefinitionService";
import { goalOperations, type GoalOperation } from "@/services/server/goalOperations";
import { runServerGoalTransaction } from "@/services/server/goalTransaction";

export const runtime = "nodejs";

const requestSchema = z.strictObject({ action: z.string(), args: z.array(z.unknown()) });

function reply(body: unknown, status: number) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function failure(status: number, code: string, message: string) {
  return reply({ success: false, code, message }, status);
}

export async function POST(request: Request) {
  try {
    const uid = await requireAuthenticatedUser(request);
    const body = await request.text();
    if (body.length > 1_000_000) {
      return failure(413, "request_too_large", "The Goals request is too large.");
    }

    const { action, args } = requestSchema.parse(decodeGoalOperation(JSON.parse(body)));
    if (!Object.hasOwn(goalOperations, action)) {
      return failure(400, "invalid_operation", "Unknown Goals operation.");
    }
    const operation = goalOperations[action as GoalOperation];
    const data = await runServerGoalTransaction<unknown>(getFirebaseAdminFirestore(), uid, () =>
      operation(uid, args),
    );
    return reply({ success: true, data }, 200);
  } catch (error) {
    if (error instanceof ServerAuthenticationError) {
      return failure(401, "unauthenticated", error.message);
    }
    if (error instanceof SyntaxError || error instanceof ZodError || error instanceof RangeError) {
      return failure(400, "invalid_goal_data", "The Goals operation or saved data failed validation.");
    }
    if (error instanceof GoalConflictError) {
      return failure(409, "conflict", error.message);
    }
    if (error instanceof GoalOperationError) {
      return failure(422, error.errorCode, error.message);
    }
    if (error instanceof GoalAssociationReferenceError || error instanceof GoalOccurrenceUnavailableError ||
        error instanceof GoalProgressLinkError) {
      return failure(422, error.name, error.message);
    }
    if (error instanceof GoalNotFoundError || error instanceof GoalOrganizationNotFoundError ||
        error instanceof GoalPersonalWritingNotFoundError || error instanceof GoalRecurringDefinitionNotFoundError) {
      return failure(404, error.name, error.message);
    }
    console.error("Goals mutation failed", error);
    return failure(500, "goal_mutation_failed", "Unable to complete the Goals operation.");
  }
}
