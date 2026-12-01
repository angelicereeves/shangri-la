import type { ReactNode } from "react";

import ProtectedRoute from "@/components/auth/ProtectedRoute";
import AppShell from "@/components/layout/AppShell";
import { ScheduleProvider } from "@/providers/ScheduleProvider";

interface AppLayoutProps {
  children: ReactNode;
}

export default function AppLayout({
  children,
}: AppLayoutProps) {
  return (
    <ProtectedRoute>
      <ScheduleProvider>
        <AppShell>
          {children}
        </AppShell>
      </ScheduleProvider>
    </ProtectedRoute>
  );
}