"use client";

import { useState } from "react";

import Link from "next/link";

import { useForm } from "react-hook-form";

import { zodResolver } from "@hookform/resolvers/zod";

import {
  Mail,
  ArrowLeft,
  MailCheck,
} from "lucide-react";

import { useAuth } from "@/hooks/useAuth";

import {
  resetPasswordSchema,
  type ResetPasswordFormValues,
} from "@/lib/validation/auth";

import {
  getAuthErrorMessage,
} from "@/lib/firebase/authErrors";

import AuthShell from "@/components/auth/AuthShell";

import FormField from "../../../../ui/FormField";
import FormAlert from "../../../../ui/FormAlert";
import SubmitButton from "../../../../ui/SubmitButton";

export default function ForgotPasswordPage() {
  const { resetPassword } = useAuth();

  const [sent, setSent] =
    useState(false);

  const [submitError, setSubmitError] =
    useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: {
      errors,
      isSubmitting,
    },
  } = useForm<ResetPasswordFormValues>({
    resolver: zodResolver(resetPasswordSchema),

    defaultValues: {
      email: "",
    },
  });

  async function onSubmit(
    values: ResetPasswordFormValues
  ) {
    setSubmitError(null);

    try {
      await resetPassword(values.email);

      setSent(true);
    } catch (error) {
      setSubmitError(
        getAuthErrorMessage(error)
      );
    }
  }

  return (
    <AuthShell
      eyebrow="Account recovery"
      title={
        sent
          ? "Check your inbox."
          : "Forgot your password?"
      }
      description={
        sent
          ? "Follow the instructions in your recovery email to regain access to your sanctuary."
          : "Enter your email address and we'll help you regain access to your account."
      }
    >

      {sent ? (
        <div className="space-y-6">

          <div className="flex size-20 items-center justify-center rounded-3xl bg-primary-light text-primary">
            <MailCheck size={38} />
          </div>

          <FormAlert
            type="success"
            message="If an account exists with that email address, a password reset link has been requested."
          />

          <p className="text-sm leading-7 text-muted">
            Check your spam or junk folder if the
            email doesn&apos;t arrive within a few minutes.
          </p>

          <Link
            href="/login"
            className="button-primary w-full"
          >
            Return to sign in
          </Link>

          <button
            type="button"
            onClick={() => setSent(false)}
            className="button-ghost w-full"
          >
            Use a different email address
          </button>

        </div>
      ) : (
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

          <SubmitButton
            loading={isSubmitting}
            loadingText="Sending recovery email..."
          >
            Send recovery link
          </SubmitButton>

          <Link
            href="/login"
            className="flex items-center justify-center gap-2 text-sm font-semibold text-primary hover:underline"
          >
            <ArrowLeft size={16} />
            Return to sign in
          </Link>

        </form>
      )}

    </AuthShell>
  );
}