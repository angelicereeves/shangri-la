"use client";

import { useState } from "react";

import { useRouter } from "next/navigation";

import {
  Leaf,
  LogOut,
  LoaderCircle,
} from "lucide-react";

import { useAuth } from "@/hooks/useAuth";

import {
  useNavigationGuard,
} from "@/hooks/useNavigationGuard";

import { ROUTES } from "@/config/routes";

import {
  getAuthErrorMessage,
} from "@/lib/firebase/authErrors";

interface SidebarFooterProps {
  onNavigate?: () => void;
}

export default function SidebarFooter({
  onNavigate,
}: SidebarFooterProps) {
  const router = useRouter();

  const { logout } = useAuth();

  const {
    requestNavigation,
    isNavigationPending,
  } = useNavigationGuard();

  const [signingOut, setSigningOut] =
    useState(false);

  const [error, setError] =
    useState<string | null>(null);

  const busy =
    signingOut || isNavigationPending;

  /* =======================================================
     Protected logout
  ======================================================= */

  async function handleLogout() {
    if (busy) {
      return;
    }

    setSigningOut(true);
    setError(null);

    try {
      await requestNavigation(async () => {
        await logout();

        onNavigate?.();

        router.replace(ROUTES.AUTH.LOGIN);
      });
    } catch (logoutError) {
      setError(
        getAuthErrorMessage(logoutError)
      );
    } finally {
      setSigningOut(false);
    }
  }

  /* =======================================================
     Footer
  ======================================================= */

  return (
    <div className="border-t border-white/15 pt-4">
      <div
        className="
          flex items-center justify-center
          gap-2 pb-4
        "
      >
        <Leaf
          size={15}
          strokeWidth={1.7}
          className="text-accent"
          aria-hidden="true"
        />

        <p
          className="
            font-serif text-sm italic
            text-white/80
          "
        >
          Progress, not perfection.
        </p>
      </div>

      {error && (
        <p
          role="alert"
          className="
            mb-3 rounded-xl border
            border-white/20 bg-black/20
            p-3 text-xs leading-5
            text-white
          "
        >
          {error}
        </p>
      )}

      <button
        type="button"
        onClick={handleLogout}
        disabled={busy}
        aria-busy={signingOut}
        className="
          flex min-h-11 w-full items-center
          gap-3 rounded-xl px-3 py-2.5
          text-left text-sm font-medium
          text-white/75 transition-colors
          hover:bg-white/10 hover:text-white
          disabled:cursor-not-allowed
          disabled:opacity-50
        "
      >
        {signingOut ? (
          <LoaderCircle
            size={18}
            className="animate-spin"
            aria-hidden="true"
          />
        ) : (
          <LogOut
            size={18}
            strokeWidth={1.8}
            aria-hidden="true"
          />
        )}

        {signingOut
          ? "Signing out..."
          : "Sign out"}
      </button>
    </div>
  );
}