import type { ReactNode } from "react";

import ProtectedRoute from "@/components/auth/ProtectedRoute";

import OnboardingRoute from "@/components/auth/OnboardingRoute";

interface OnboardingLayoutProps {
  children: ReactNode;
}

export default function OnboardingLayout({
  children,
}: OnboardingLayoutProps) {
  return (
    <ProtectedRoute requireOnboarding={false}>
      <OnboardingRoute>
        {children}
      </OnboardingRoute>
    </ProtectedRoute>
  );
}