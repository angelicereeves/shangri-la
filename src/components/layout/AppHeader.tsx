"use client";

import GuardedLink from "@/components/shared/GuardedLink";

import {
  Menu,
  ChevronDown,
} from "lucide-react";

import { useAuth } from "@/hooks/useAuth";

import {
  useNavigation,
} from "@/hooks/useNavigation";

import { ROUTES } from "@/config/routes";

import Avatar from "../../../ui/Avatar";

import HeaderDate from "./HeaderDate";

import {
  NotificationBell,
} from "@/features/notifications/components/NotificationBell";

interface AppHeaderProps {
  onOpenMenu?: () => void;

  menuOpen?: boolean;

  menuId?: string;
}

export default function AppHeader({
  onOpenMenu,
  menuOpen = false,
  menuId = "mobile-sidebar",
}: AppHeaderProps) {
  const { profile } = useAuth();

  const { page } = useNavigation();

  const PageIcon = page.icon;

  return (
    <header
      className="
        safe-top sticky top-0 z-30
        border-b border-border
        bg-surface/95 backdrop-blur-md
      "
    >
      <div
        className="
          flex min-h-[var(--header-height)]
          items-center justify-between
          gap-3 px-4 py-3
          sm:gap-5 sm:px-6
          lg:px-8
        "
      >
        {/* Page context */}

        <div className="flex min-w-0 items-center gap-3">
          {onOpenMenu && (
            <button
              type="button"
              onClick={onOpenMenu}
              aria-label="Open navigation"
              aria-expanded={menuOpen}
              aria-controls={menuId}
              className="
                flex size-11 shrink-0
                items-center justify-center
                rounded-xl border border-border
                bg-surface text-foreground
                transition-colors
                hover:border-primary/30
                hover:bg-primary-light
                hover:text-primary
                lg:hidden
              "
            >
              <Menu
                size={22}
                strokeWidth={1.8}
                aria-hidden="true"
              />
            </button>
          )}

          {PageIcon && (
            <div
              className="
                hidden size-11 shrink-0
                items-center justify-center
                rounded-xl bg-primary-light
                text-primary lg:flex
              "
            >
              <PageIcon
                size={21}
                strokeWidth={1.8}
                aria-hidden="true"
              />
            </div>
          )}

          <div className="min-w-0">
            <p
              className="
                truncate font-heading
                text-lg font-semibold
                leading-tight text-foreground
                sm:text-xl
              "
            >
              {page.title}
            </p>

            <p
              className="
                mt-1 hidden truncate
                text-xs text-muted md:block
              "
            >
              {page.description}
            </p>
          </div>
        </div>

        {/* Date and account */}

        <div
          className="
            flex shrink-0 items-center
            gap-3 sm:gap-5
          "
        >
          <HeaderDate />

          <NotificationBell />

          <div
            aria-hidden="true"
            className="
              hidden h-9 w-px
              bg-border sm:block
            "
          />

          {profile && (
            <GuardedLink
              href={ROUTES.SETTINGS.ROOT}
              aria-label="Manage your account"
              className="
                group flex items-center
                gap-2 rounded-xl
                transition-colors
                hover:bg-primary-light
                sm:p-1.5
              "
            >
              <Avatar
                name={profile.displayName}
                variant="gradient"
                size="md"
              />

              <div className="hidden max-w-28 text-left xl:block">
                <p className="truncate text-sm font-semibold">
                  {profile.firstName}
                </p>

                <p className="mt-0.5 text-[11px] text-muted">
                  My account
                </p>
              </div>

              <ChevronDown
                size={14}
                aria-hidden="true"
                className="
                  hidden text-muted
                  transition-colors
                  group-hover:text-primary
                  xl:block
                "
              />
            </GuardedLink>
          )}
        </div>
      </div>
    </header>
  );
}