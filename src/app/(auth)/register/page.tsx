"use client";

import { useState } from "react";

import Link from "next/link";

import { useForm } from "react-hook-form";

import { zodResolver } from "@hookform/resolvers/zod";

import {
  Mail,
  UserRound,
  ShieldCheck,
} from "lucide-react";

import { useAuth } from "@/hooks/useAuth";

import {
  registerFormSchema,
  type RegisterFormValues,
} from "@/lib/validation/auth";

import {
  getAuthErrorMessage,
} from "@/lib/firebase/authErrors";

import AuthShell from "@/components/auth/AuthShell";

import FormField from "../../../../ui/FormField";
import PasswordField from "../../../../ui/PasswordField";
import FormAlert from "../../../../ui/FormAlert";
import SubmitButton from "../../../../ui/SubmitButton";

export default function RegisterPage() {
  const {
    register: registerAccount,
    clearError,
  } = useAuth();

  const [submitError, setSubmitError] =
    useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: {
      errors,
      isSubmitting,
    },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(registerFormSchema),

    defaultValues: {
      displayName: "",
      email: "",
      password: "",
      confirmPassword: "",
    },
  });

  async function onSubmit(
    values: RegisterFormValues
  ) {
    setSubmitError(null);
    clearError();

    try {
      await registerAccount({
        displayName: values.displayName,
        email: values.email,
        password: values.password,
      });

      // GuestRoute handles the redirect.
    } catch (error) {
      setSubmitError(
        getAuthErrorMessage(error)
      );
    }
  }

  return (
    <AuthShell
      eyebrow="Begin your journey"
      title="Make it yours."
      description="Create your personal sanctuary and take the first step toward a more intentional life."
    >

      <form
        noValidate
        onSubmit={handleSubmit(onSubmit)}
        className="space-y-5"
      >

        {submitError && (
          <FormAlert message={submitError} />
        )}

        <FormField
          {...register("displayName")}
          label="Your name"
          placeholder="What should we call you?"
          autoComplete="name"
          icon={<UserRound size={18} />}
          error={errors.displayName?.message}
        />

        <FormField
          {...register("email")}
          label="Email address"
          type="email"
          placeholder="you@example.com"
          autoComplete="email"
          icon={<Mail size={18} />}
          error={errors.email?.message}
        />

        <PasswordField
          {...register("password")}
          label="Password"
          placeholder="Create a password"
          autoComplete="new-password"
          hint="Use at least 8 characters."
          error={errors.password?.message}
        />

        <PasswordField
          {...register("confirmPassword")}
          label="Confirm password"
          placeholder="Enter your password again"
          autoComplete="new-password"
          error={
            errors.confirmPassword?.message
          }
        />

        <SubmitButton
          loading={isSubmitting}
          loadingText="Creating your sanctuary..."
        >
          Create my account
        </SubmitButton>

      </form>

      <div className="mt-6 flex items-start gap-3 rounded-xl bg-primary-light p-4">

        <ShieldCheck
          size={20}
          className="shrink-0 text-primary"
        />

        <p className="text-xs leading-6 text-muted">
          Your profile and personal records are
          private by default. You choose what you
          want to share.
        </p>

      </div>

      <p className="mt-7 text-center text-sm text-muted">
        Already have an account?{" "}

        <Link
          href="/login"
          className="font-semibold text-primary hover:underline"
        >
          Sign in
        </Link>
      </p>

    </AuthShell>
  );
}