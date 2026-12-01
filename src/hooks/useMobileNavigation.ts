"use client";

import {
  useCallback,
  useEffect,
  useState,
} from "react";

import { usePathname } from "next/navigation";

const DESKTOP_MEDIA_QUERY =
  "(min-width: 1024px)";

interface DrawerState {
  pathname: string;
  open: boolean;
}

export function useMobileNavigation() {
  const pathname = usePathname();

  const [drawer, setDrawer] =
    useState<DrawerState>({
      pathname,
      open: false,
    });

  // Reset the drawer whenever the
  // application changes routes.

  if (drawer.pathname !== pathname) {
    setDrawer({
      pathname,
      open: false,
    });
  }

  const isOpen =
    drawer.pathname === pathname &&
    drawer.open;

  const openMenu = useCallback(() => {
    if (
      window.matchMedia(
        DESKTOP_MEDIA_QUERY
      ).matches
    ) {
      return;
    }

    setDrawer({
      pathname,
      open: true,
    });
  }, [pathname]);

  const closeMenu = useCallback(() => {
    setDrawer((current) => {
      if (!current.open) {
        return current;
      }

      return {
        ...current,
        open: false,
      };
    });
  }, []);

  const toggleMenu = useCallback(() => {
    if (
      window.matchMedia(
        DESKTOP_MEDIA_QUERY
      ).matches
    ) {
      return;
    }

    setDrawer((current) => ({
      pathname,
      open:
        current.pathname === pathname
          ? !current.open
          : true,
    }));
  }, [pathname]);

  useEffect(() => {
    const mediaQuery = window.matchMedia(
      DESKTOP_MEDIA_QUERY
    );

    function handleResize(
      event: MediaQueryListEvent
    ) {
      if (event.matches) {
        closeMenu();
      }
    }

    mediaQuery.addEventListener(
      "change",
      handleResize
    );

    return () => {
      mediaQuery.removeEventListener(
        "change",
        handleResize
      );
    };
  }, [closeMenu]);

  return {
    isOpen,
    openMenu,
    closeMenu,
    toggleMenu,
  };
}