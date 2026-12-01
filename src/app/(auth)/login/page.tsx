"use client";

import { useState } from "react";

import Link from "next/link";

import { useForm } from "react-hook-form";

import { zodResolver } from "@hookform/resolvers/zod";

import { Mail } from "lucide-react";

import { useAuth } from "@/hooks/useAuth";

import {
  loginSchema,
  type LoginFormValues,
} from "@/lib/validation/auth";

import {
  getAuthErrorMessage,
} from "@/lib/firebase/authErrors";

import AuthShell from "@/components/auth/AuthShell";

import FormField from "../../../../ui/FormField";
import PasswordField from "../../../../ui/PasswordField";
import FormAlert from "../../../../ui/FormAlert";
import SubmitButton from "../../../../ui/SubmitButton";

export default function LoginPage() {
  const {
    login,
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
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),

    defaultValues: {
      email: "",
      password: "",
    },
  });

  async function onSubmit(
    values: LoginFormValues
  ) {
    setSubmitError(null);
    clearError();

    try {
      await login(values);

      // GuestRoute handles the redirect.
    } catch (error) {
      setSubmitError(
        getAuthErrorMessage(error)
      );
    }
  }

  return (
    <AuthShell
      eyebrow="Welcome back"
      title="Hello again."
      description="Return to your sanctuary and continue becoming the person you want to be."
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
          placeholder="Enter your password"
          autoComplete="current-password"
          error={errors.password?.message}
        />

        <div className="flex justify-end">

          <Link
            href="/forgot-password"
            className="text-sm font-semibold text-primary hover:underline"
          >
            Forgot your password?
          </Link>

        </div>

        <SubmitButton
          loading={isSubmitting}
          loadingText="Entering your sanctuary..."
        >
          Sign in
        </SubmitButton>

      </form>

      <p className="mt-8 text-center text-sm text-muted">
        New to Shangri-La?{" "}

        <Link
          href="/register"
          className="font-semibold text-primary hover:underline"
        >
          Begin your journey
        </Link>
      </p>

    </AuthShell>
  );
}