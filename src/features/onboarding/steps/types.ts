import type {
  OnboardingData,
} from "@/types/onboarding";

export interface OnboardingStepProps {
  data: OnboardingData;

  onChange: (
    updates: Partial<OnboardingData>
  ) => void;

  disabled?: boolean;
}