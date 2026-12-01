"use client";

import type { ReactNode } from "react";

import Sidebar from "./Sidebar";
import AppHeader from "./AppHeader";
import MobileDrawer from "./MobileDrawer";
import MobileNavigation from "./MobileNavigation";

import {
  useMobileNavigation,
} from "@/hooks/useMobileNavigation";

interface AppShellProps {
  children: ReactNode;
}

export default function AppShell({
  children,
}: AppShellProps) {
  const {
    isOpen,
    openMenu,
    closeMenu,
  } = useMobileNavigation();

  const mobileMenuId = "mobile-sidebar";

  return (
    <div className="app-shell min-h-dvh bg-background">

      {/* Accessibility */}

      <a
        href="#main-content"
        className="skip-link"
      >
        Skip to main content
      </a>

      {/* Permanent desktop sidebar */}

      <Sidebar />

      {/* Mobile navigation drawer */}

      <MobileDrawer
        id={mobileMenuId}
        open={isOpen}
        onClose={closeMenu}
      />

      {/* Main application workspace */}

      <div
        className="
          app-workspace
          flex min-h-dvh min-w-0 flex-col
          lg:ml-[var(--sidebar-width)]
        "
      >
        {/* Permanent application header */}

        <AppHeader
          onOpenMenu={openMenu}
          menuOpen={isOpen}
          menuId={mobileMenuId}
        />

        {/* Individual page content */}

        <main
          id="main-content"
          tabIndex={-1}
          className="
            app-main min-w-0 flex-1
          "
        >
          {children}
        </main>
      </div>

      {/* Permanent mobile bottom navigation */}

      <MobileNavigation
        onOpenMenu={openMenu}
        menuOpen={isOpen}
        menuId={mobileMenuId}
      />
    </div>
  );
}