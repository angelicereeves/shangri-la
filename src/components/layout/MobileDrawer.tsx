"use client";

import {
  useEffect,
  useRef,
} from "react";

import SidebarContent from "./SidebarContent";

interface MobileDrawerProps {
  open: boolean;

  onClose: () => void;

  id?: string;
}

export default function MobileDrawer({
  open,
  onClose,
  id = "mobile-sidebar",
}: MobileDrawerProps) {
  const dialogRef =
    useRef<HTMLDialogElement>(null);

  const previousFocusRef =
    useRef<HTMLElement | null>(null);

  // Synchronize React state with the
  // browser's native modal dialog.

  useEffect(() => {
    const dialog = dialogRef.current;

    if (!dialog) {
      return;
    }

    if (open && !dialog.open) {
      previousFocusRef.current =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;

      dialog.showModal();

      const closeButton =
        dialog.querySelector<HTMLElement>(
          "[data-drawer-close]"
        );

      closeButton?.focus({
        preventScroll: true,
      });
    }

    if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Prevent background scrolling
  // while the drawer is open.

  useEffect(() => {
    if (!open) {
      return;
    }

    const previousOverflow =
      document.body.style.overflow;

    document.body.style.overflow = "hidden";

    return () => {
      document.body.style.overflow =
        previousOverflow;
    };
  }, [open]);

  function handleNativeClose() {
    onClose();

    const previousFocus =
      previousFocusRef.current;

    if (
      previousFocus?.isConnected &&
      previousFocus.getClientRects().length > 0
    ) {
      previousFocus.focus({
        preventScroll: true,
      });
    }

    previousFocusRef.current = null;
  }

  return (
    <dialog
      ref={dialogRef}
      id={id}
      aria-label="Shangri-La navigation"
      aria-modal="true"
      className="mobile-drawer"
      onClose={handleNativeClose}
      onCancel={(event) => {
        event.preventDefault();

        onClose();
      }}
      onClick={(event) => {
        if (
          event.target ===
          event.currentTarget
        ) {
          onClose();
        }
      }}
    >
      <div className="h-full min-h-0">
        <SidebarContent
          onNavigate={onClose}
          onClose={onClose}
        />
      </div>
    </dialog>
  );
}