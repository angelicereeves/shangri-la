import type { Metadata } from "next";

import OnboardingFlow from "@/features/onboarding/OnboardingFlow";

export const metadata: Metadata = {
  title: "Create your sanctuary",

  description:
    "Personalize your Shangri-La experience and begin your journey toward more intentional living.",
};

export default function OnboardingPage() {
  return <OnboardingFlow />;
}