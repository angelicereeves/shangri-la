"use client";

import GuardedLink from "@/components/shared/GuardedLink";

import {
  useNavigation,
} from "@/hooks/useNavigation";

import {
  normalizePath,
} from "@/lib/utils/navigation";

interface SidebarNavigationProps {
  onNavigate?: () => void;
}

export default function SidebarNavigation({
  onNavigate,
}: SidebarNavigationProps) {
  const {
    groups,
    isActive,
    pathname,
  } = useNavigation();

  return (
    <nav
      aria-label="Main navigation"
      className="space-y-6"
    >
      {groups.map((group) => (
        <div key={group.id}>
          <h2
            className="
              mb-2 px-3 text-[10px]
              font-semibold uppercase
              tracking-[0.17em]
              text-white/65
            "
          >
            {group.label}
          </h2>

          <ul className="space-y-1">
            {group.items.map((item) => {
              const Icon = item.icon;

              const active = isActive(item);

              const exactMatch =
                normalizePath(pathname) ===
                normalizePath(item.href);

              return (
                <li key={item.id}>
                  <GuardedLink
                    href={item.href}
                    onNavigationComplete={onNavigate}
                    aria-current={
                      exactMatch
                        ? "page"
                        : active
                          ? "location"
                          : undefined
                    }
                    className={`
                      group relative flex
                      min-h-11 items-center
                      gap-3 rounded-xl
                      px-3 py-2.5
                      text-sm leading-5
                      transition-colors

                      ${
                        active
                          ? `
                            bg-white/20
                            font-semibold
                            text-white
                          `
                          : `
                            font-medium
                            text-white/80
                            hover:bg-white/10
                            hover:text-white
                          `
                      }
                    `}
                  >
                    {active && (
                      <span
                        aria-hidden="true"
                        className="
                          absolute bottom-2
                          left-0 top-2 w-1
                          rounded-full
                          bg-accent
                        "
                      />
                    )}

                    <Icon
                      size={19}
                      strokeWidth={
                        active ? 2.2 : 1.8
                      }
                      aria-hidden="true"
                      className={`
                        shrink-0 transition-colors

                        ${
                          active
                            ? "text-accent"
                            : `
                              text-white/75
                              group-hover:text-white
                            `
                        }
                      `}
                    />

                    <span className="min-w-0">
                      {item.label}
                    </span>
                  </GuardedLink>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}