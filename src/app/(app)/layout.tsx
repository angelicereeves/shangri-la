import type { ReactNode } from "react";

import ProtectedRoute from "@/components/auth/ProtectedRoute";
import AppShell from "@/components/layout/AppShell";

import {
  ScheduleProvider,
} from "@/providers/ScheduleProvider";

import {
  NavigationGuardProvider,
} from "@/providers/NavigationGuardProvider";

interface AppLayoutProps {
  children: ReactNode;
}

export default function AppLayout({
  children,
}: AppLayoutProps) {
  return (
    <ProtectedRoute>
      <ScheduleProvider>
        <NavigationGuardProvider>
          <AppShell>
            {children}
          </AppShell>
        </NavigationGuardProvider>
      </ScheduleProvider>
    </ProtectedRoute>
  );
}