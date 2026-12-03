"use client";

import { X } from "lucide-react";

import Brand from "@/components/shared/Brand";

import SidebarProfile from "./SidebarProfile";
import SidebarNavigation from "./SidebarNavigation";
import SidebarFooter from "./SidebarFooter";

import { ROUTES } from "@/config/routes";

interface SidebarContentProps {
  onNavigate?: () => void;

  onClose?: () => void;
}

export default function SidebarContent({
  onNavigate,
  onClose,
}: SidebarContentProps) {
  return (
    <div
      className="
        theme-gradient sidebar-content
        relative isolate flex h-full
        min-h-0 flex-col overflow-hidden
        text-white
      "
    >
      {/* Decorative background */}

      <div
        aria-hidden="true"
        className="
          pointer-events-none absolute
          -right-32 -top-24 size-80
          rounded-full border border-white/10
        "
      />

      <div
        aria-hidden="true"
        className="
          pointer-events-none absolute
          -right-24 -top-16 size-64
          rounded-full border border-white/10
        "
      />

      <div
        aria-hidden="true"
        className="
          pointer-events-none absolute
          -bottom-24 -left-20 size-64
          rounded-full bg-accent/10
          blur-3xl
        "
      />

      {/* Branding and profile */}

      <div
        className="
          sidebar-top relative shrink-0
          px-5 pb-5 pt-6
        "
      >
        <div
          className="
            flex items-center
            justify-between gap-3
          "
        >
          <div className="min-w-0">
            <Brand
              light
              showTagline
              guarded
              href={ROUTES.DASHBOARD}
              onNavigationComplete={onNavigate}
            />
          </div>

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close navigation"
              data-drawer-close
              className="
                flex size-11 shrink-0
                items-center justify-center
                rounded-xl border
                border-white/15 bg-white/10
                text-white/85
                transition-colors
                hover:bg-white/20
                hover:text-white
              "
            >
              <X
                size={21}
                strokeWidth={1.8}
                aria-hidden="true"
              />
            </button>
          )}
        </div>

        <div className="sidebar-profile-spacing mt-7">
          <SidebarProfile
            onNavigate={onNavigate}
          />
        </div>
      </div>

      {/* Scrollable navigation */}

      <div
        className="
          sidebar-scroll relative min-h-0
          flex-1 overflow-y-auto
          overscroll-contain px-4 pb-6
        "
      >
        <SidebarNavigation
          onNavigate={onNavigate}
        />
      </div>

      {/* Account controls */}

      <div
        className="
          sidebar-bottom relative shrink-0
          px-5 pb-4 pt-1
        "
      >
        <SidebarFooter
          onNavigate={onNavigate}
        />
      </div>
    </div>
  );
}