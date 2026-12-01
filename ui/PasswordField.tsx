"use client";

import { useState } from "react";

import type {
  InputHTMLAttributes,
  Ref,
} from "react";

import {
  Eye,
  EyeOff,
  LockKeyhole,
} from "lucide-react";

import FormField from "./FormField";

interface PasswordFieldProps
  extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: string;
  hint?: string;
  ref?: Ref<HTMLInputElement>;
}

export default function PasswordField(
  props: PasswordFieldProps
) {
  const [visible, setVisible] =
    useState(false);

  return (
    <FormField
      {...props}
      type={visible ? "text" : "password"}
      icon={<LockKeyhole size={18} />}
      trailing={
        <button
          type="button"
          onClick={() => setVisible(!visible)}
          aria-label={
            visible
              ? "Hide password"
              : "Show password"
          }
          className="flex size-9 items-center justify-center rounded-lg text-muted transition-colors hover:bg-primary-light hover:text-primary"
        >
          {visible ? (
            <EyeOff size={18} />
          ) : (
            <Eye size={18} />
          )}
        </button>
      }
    />
  );
}