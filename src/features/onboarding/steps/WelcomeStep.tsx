"use client";

import {
  Leaf,
  UserRound,
  Heart,
  ShieldCheck,
} from "lucide-react";

import FormField from "../../../../ui/FormField";

import OnboardingStepHeader from "../components/OnboardingStepHeader";

import type {
  OnboardingStepProps,
} from "./types";

export default function WelcomeStep({
  data,
  onChange,
  disabled = false,
}: OnboardingStepProps) {
  return (
    <div>
      <OnboardingStepHeader
        icon={Leaf}
        eyebrow="A new beginning"
        title="Let's start with you."
        description="Shangri-La is a space for becoming more intentional about the life you want to live."
      />

      <div className="surface-card max-w-2xl p-6 sm:p-9">
        <h2 className="text-2xl">
          What should we call you?
        </h2>

        <p className="mt-3 text-sm leading-6 text-muted">
          Choose the name that feels most natural
          to you. This is how Shangri-La will
          greet you throughout your journey.
        </p>

        <div className="mt-7">
          <FormField
            id="preferred-name"
            name="preferredName"
            label="Preferred name"
            icon={<UserRound size={18} />}
            value={data.firstName}
            disabled={disabled}
            maxLength={80}
            autoComplete="given-name"
            placeholder="Your preferred name"
            onChange={(event) =>
              onChange({
                firstName: event.target.value,
              })
            }
          />
        </div>

        <p className="mt-4 text-xs leading-5 text-muted">
          You can change this at any time
          in your account settings.
        </p>
      </div>

      <div className="mt-8 grid max-w-2xl gap-4 sm:grid-cols-2">
        <div className="flex items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-light text-primary">
            <Heart size={19} />
          </div>

          <div>
            <p className="text-sm font-semibold">
              Your own pace
            </p>

            <p className="mt-1 text-xs leading-5 text-muted">
              There is no perfect way to grow.
              This journey belongs to you.
            </p>
          </div>
        </div>

        <div className="flex items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-light text-primary">
            <ShieldCheck size={19} />
          </div>

          <div>
            <p className="text-sm font-semibold">
              Your private space
            </p>

            <p className="mt-1 text-xs leading-5 text-muted">
              Your personal information stays
              within your own account unless
              you choose to share it.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}