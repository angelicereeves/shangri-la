import { z } from "zod";

export const displayNameSchema = z
  .string()
  .trim()
  .min(1, "Please enter your name.")
  .max(80, "Your name is too long.");

export const emailSchema = z
  .string()
  .trim()
  .email("Please enter a valid email address.");

export const firstNameSchema = z
  .string()
  .trim()
  .min(1, "Please enter your preferred name.")
  .max(80, "Your name is too long.");

export const userProfileSchema = z.object({
  uid: z.string().min(1),

  email: emailSchema,

  displayName: displayNameSchema,

  firstName: firstNameSchema,

  photoURL: z.string().url().optional(),

  role: z.enum(["user", "admin"]),

  onboardingStatus: z.enum([
    "not-started",
    "in-progress",
    "completed",
  ]),

  onboardingVersion: z
    .number()
    .int()
    .nonnegative()
    .optional(),

  createdAt: z.string().datetime(),

  updatedAt: z.string().datetime(),

  lastLoginAt: z.string().datetime().optional(),
});

export const profileUpdateSchema = z
  .object({
    displayName: displayNameSchema.optional(),

    firstName: firstNameSchema.optional(),

    photoURL: z.string().url().optional(),

    onboardingStatus: z
      .enum([
        "not-started",
        "in-progress",
        "completed",
      ])
      .optional(),
  })
  .strict();

export type ProfileUpdate = z.infer<
  typeof profileUpdateSchema
>;