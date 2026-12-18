"use client";

import Link from "next/link";
import { useToast } from "@/components/shared/ToastProvider";

import {
  usePathname,
  useRouter,
} from "next/navigation";

import type {
  ComponentProps,
} from "react";

import {
  useNavigationGuard,
} from "@/hooks/useNavigationGuard";

/* =========================================================
   Component props
========================================================= */

type GuardedLinkProps = Omit<
  ComponentProps<typeof Link>,
  "href" | "onNavigate"
> & {
  href: string;

  onNavigationComplete?: () => void;
};

/* =========================================================
   Protected internal link
========================================================= */

export default function GuardedLink({
  href,
  replace = false,
  scroll,
  onNavigationComplete,
  ...props
}: GuardedLinkProps) {
  const router = useRouter();
  const { notify } = useToast();

  const pathname = usePathname();

  const {
    requestNavigation,
  } = useNavigationGuard();

  return (
    <Link
      {...props}
      href={href}
      replace={replace}
      scroll={scroll}
      onNavigate={(event) => {
        const destination = new URL(
          href,
          window.location.href
        );

        const current = new URL(
          window.location.href
        );

        // Allow navigation within the
        // current page without flushing.

        if (
          destination.pathname === pathname &&
          destination.search === current.search
        ) {
          onNavigationComplete?.();

          return;
        }

        // Prevent Next.js from navigating
        // until the registered guards approve.

        event.preventDefault();

        void requestNavigation(() => {
          onNavigationComplete?.();

          if (replace) {
            router.replace(href, {
              scroll,
            });
          } else {
            router.push(href, {
              scroll,
            });
          }
        }).catch(() => {
          notify({
            title: "Navigation could not be completed",
            description: "Please try again.",
            tone: "error",
            dedupeKey: "navigation-error",
          });
        });
      }}
    />
  );
}