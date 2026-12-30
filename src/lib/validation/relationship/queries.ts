import { z } from "zod";

import {
  relationshipIdentifierSchema,
} from "./connections";

const paginationFields = {
  limit: z.number()
    .int()
    .min(1)
    .max(50)
    .default(25),

  afterId:
    relationshipIdentifierSchema.optional(),
};

export const listInvitationsSchema = z
  .object({
    ...paginationFields,

    direction: z.enum([
      "incoming",
      "outgoing",
    ]),
  })
  .strict();

export const listConnectionsSchema = z
  .object({
    ...paginationFields,
  })
  .strict();

export const getInvitationSchema = z
  .object({
    invitationId:
      relationshipIdentifierSchema,
  })
  .strict();

export const getConnectionSchema = z
  .object({
    connectionId:
      relationshipIdentifierSchema,
  })
  .strict();
