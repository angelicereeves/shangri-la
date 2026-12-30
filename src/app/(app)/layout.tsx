import type { ReactNode } from "react";

import ProtectedRoute from "@/components/auth/ProtectedRoute";
import AppShell from "@/components/layout/AppShell";

import {
  NotificationProvider,
} from "@/providers/NotificationProvider";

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
          <NotificationProvider>
            <AppShell>
              {children}
            </AppShell>
          </NotificationProvider>
        </NavigationGuardProvider>
      </ScheduleProvider>
    </ProtectedRoute>
  );
}