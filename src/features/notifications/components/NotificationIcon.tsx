import {
  UserPlus,
  Users,
  UserMinus,
  Share2,
  Handshake,
  ShieldAlert,
  Activity,
} from "lucide-react";

import type {
  NotificationPresentationIcon,
  NotificationPresentationTone,
} from "../shared/notificationPresentation";

const icons = {
  invitation: UserPlus,
  connection: Users,
  disconnection: UserMinus,
  sharing: Share2,
  collaboration: Handshake,
  permission: ShieldAlert,
  activity: Activity,
};

export function NotificationIcon({
  icon,
  tone,
}: {
  icon: NotificationPresentationIcon;
  tone: NotificationPresentationTone;
}) {
  const Icon = icons[icon];

  const toneClass =
    tone === "warning"
      ? "bg-amber-500/10 text-amber-600 dark:text-amber-400"
      : "bg-current/5";

  return (
    <span
      aria-hidden="true"
      className={[
        "flex h-10 w-10 shrink-0",
        "items-center justify-center",
        "rounded-xl",
        toneClass,
      ].join(" ")}
    >
      <Icon
        size={19}
        strokeWidth={1.8}
      />
    </span>
  );
}
