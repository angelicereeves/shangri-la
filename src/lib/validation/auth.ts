import { z } from "zod";

import {
  displayNameSchema,
  emailSchema,
} from "./user";

export const passwordSchema = z
  .string()
  .min(
    8,
    "Your password must contain at least 8 characters."
  )
  .max(
    128,
    "Your password is too long."
  );

export const registerSchema = z.object({
  displayName: displayNameSchema,
  email: emailSchema,
  password: passwordSchema,
});

export const registerFormSchema = registerSchema
  .extend({
    confirmPassword: z.string(),
  })
  .refine(
    (data) =>
      data.password === data.confirmPassword,
    {
      message: "Your passwords do not match.",
      path: ["confirmPassword"],
    }
  );

export const loginSchema = z.object({
  email: emailSchema,

  password: z
    .string()
    .min(1, "Please enter your password."),
});

export const resetPasswordSchema = z.object({
  email: emailSchema,
});

export type RegisterFormValues = z.infer<
  typeof registerFormSchema
>;

export type LoginFormValues = z.infer<
  typeof loginSchema
>;

export type ResetPasswordFormValues = z.infer<
  typeof resetPasswordSchema
>;