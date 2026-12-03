"use client";

import GuardedLink from "@/components/shared/GuardedLink";

import {
  useNavigation,
} from "@/hooks/useNavigation";

interface MobileNavigationProps {
  onOpenMenu: () => void;

  menuOpen?: boolean;

  menuId?: string;
}

export default function MobileNavigation({
  onOpenMenu,
  menuOpen = false,
  menuId = "mobile-sidebar",
}: MobileNavigationProps) {
  const {
    mobileItems,
    isMobileActive,
  } = useNavigation();

  return (
    <nav
      aria-label="Mobile navigation"
      className="
        mobile-bottom-navigation
        fixed inset-x-0 bottom-0 z-40
        border-t border-border
        bg-surface/95 backdrop-blur-xl
        lg:hidden
      "
    >
      <div
        className="
          mx-auto flex
          min-h-[var(--mobile-nav-height)]
          max-w-2xl items-stretch
          justify-around gap-1 px-2 py-2
          sm:gap-3 sm:px-5
        "
      >
        {mobileItems.map((item) => {
          const Icon = item.icon;

          const active =
            item.action === "open-menu"
              ? menuOpen
              : isMobileActive(item);

          const itemClassName = `
            relative flex min-w-0 flex-1
            flex-col items-center
            justify-center gap-1.5
            rounded-2xl px-1 py-1.5
            transition-colors
            sm:px-3

            ${
              active
                ? "font-semibold text-primary"
                : `
                  font-medium text-muted
                  hover:bg-primary-light
                  hover:text-primary
                `
            }
          `;

          const content = (
            <>
              <span
                className={`
                  relative flex h-8 w-12
                  items-center justify-center
                  rounded-xl
                  transition-colors

                  ${
                    active
                      ? "bg-primary-light"
                      : "bg-transparent"
                  }
                `}
              >
                <Icon
                  size={22}
                  strokeWidth={
                    active ? 2.2 : 1.8
                  }
                  aria-hidden="true"
                />
              </span>

              <span
                className="
                  max-w-full truncate
                  text-[10px] leading-4
                  sm:text-xs
                "
              >
                {item.label}
              </span>

              {active && (
                <span
                  aria-hidden="true"
                  className="
                    absolute bottom-0
                    h-0.5 w-4 rounded-full
                    bg-primary
                  "
                />
              )}
            </>
          );

          if (item.action === "open-menu") {
            return (
              <button
                key={item.id}
                type="button"
                onClick={onOpenMenu}
                aria-label="Open full navigation"
                aria-expanded={menuOpen}
                aria-controls={menuId}
                className={itemClassName}
              >
                {content}
              </button>
            );
          }

          if (!item.href) {
            return null;
          }

          return (
            <GuardedLink
              key={item.id}
              href={item.href}
              aria-current={
                active
                  ? "location"
                  : undefined
              }
              className={itemClassName}
            >
              {content}
            </GuardedLink>
          );
        })}
      </div>
    </nav>
  );
}