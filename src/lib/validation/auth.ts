import { z } from "zod";

import {
  displayNameSchema,
  emailSchema,
} from "./user";

const authEmailSchema = emailSchema.toLowerCase();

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
  email: authEmailSchema,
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
  email: authEmailSchema,

  password: z
    .string()
    .min(1, "Please enter your password.")
    .max(4096, "Your password is too long."),
});

export const resetPasswordSchema = z.object({
  email: authEmailSchema,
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
/* =========================================================
   Account security
========================================================= */

export const currentPasswordSchema = z
  .string()
  .min(1, "Please enter your current password.");

export const changePasswordSchema = z
  .object({
    currentPassword: currentPasswordSchema,
    newPassword: passwordSchema,
  })
  .strict()
  .refine(
    (data) =>
      data.currentPassword !== data.newPassword,
    {
      message:
        "Your new password must differ from your current password.",
      path: ["newPassword"],
    }
  );

export const changePasswordFormSchema = z
  .object({
    currentPassword: currentPasswordSchema,
    newPassword: passwordSchema,
    confirmPassword: z.string(),
  })
  .strict()
  .superRefine((data, context) => {
    if (data.currentPassword === data.newPassword) {
      context.addIssue({
        code: "custom",
        path: ["newPassword"],
        message:
          "Your new password must differ from your current password.",
      });
    }

    if (data.newPassword !== data.confirmPassword) {
      context.addIssue({
        code: "custom",
        path: ["confirmPassword"],
        message: "Your passwords do not match.",
      });
    }
  });

export const changeEmailSchema = z
  .object({
    currentPassword: currentPasswordSchema,
    newEmail: emailSchema.max(320),
  })
  .strict();

export type ChangePasswordInput = z.infer<
  typeof changePasswordSchema
>;

export type ChangePasswordFormValues = z.infer<
  typeof changePasswordFormSchema
>;

export type ChangeEmailInput = z.infer<
  typeof changeEmailSchema
>;
