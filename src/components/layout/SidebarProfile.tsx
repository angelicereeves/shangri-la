"use client";

import GuardedLink from "@/components/shared/GuardedLink";

import {
  ChevronRight,
  Sparkles,
} from "lucide-react";

import { useAuth } from "@/hooks/useAuth";
import { useTheme } from "@/hooks/useTheme";

import { ROUTES } from "@/config/routes";

import {
  getInitials,
} from "@/lib/utils/profile";

interface SidebarProfileProps {
  onNavigate?: () => void;
}

export default function SidebarProfile({
  onNavigate,
}: SidebarProfileProps) {
  const { profile } = useAuth();

  const { activeTheme } = useTheme();

  if (!profile) {
    return null;
  }

  const initials = getInitials(
    profile.displayName
  );

  return (
    <GuardedLink
      href={ROUTES.SETTINGS.ROOT}
      onNavigationComplete={onNavigate}
      aria-label="Manage your account"
      className="
        group relative flex items-center
        gap-3 overflow-hidden rounded-2xl
        border border-white/15 bg-white/10
        p-3.5 transition-colors
        hover:bg-white/15
      "
    >
      <div
        aria-hidden="true"
        className="
          absolute -right-8 -top-8 size-24
          rounded-full bg-accent/10 blur-2xl
        "
      />

      <div
        className="
          relative flex size-12 shrink-0
          items-center justify-center
          rounded-xl border border-white/20
          bg-white/15 font-heading
          text-lg font-semibold text-white
        "
      >
        {initials}
      </div>

      <div className="relative min-w-0 flex-1">
        <p className="truncate font-semibold text-white">
          {profile.firstName}
        </p>

        <div className="mt-1 flex items-center gap-1.5">
          <Sparkles
            size={11}
            className="shrink-0 text-accent"
          />

          <p className="truncate text-[11px] text-white/75">
            {activeTheme.name}
          </p>
        </div>
      </div>

      <ChevronRight
        size={16}
        className="
          relative shrink-0 text-white/50
          transition-transform
          group-hover:translate-x-0.5
          group-hover:text-white
        "
      />
    </GuardedLink>
  );
}