export function NotificationBadge({
  count,
}: {
  count: number;
}) {
  if (count <= 0) {
    return null;
  }

  return (
    <span
      aria-hidden="true"
      className="
        pointer-events-none absolute
        -right-1 -top-1
        flex h-5 min-w-5
        items-center justify-center
        rounded-full bg-primary
        px-1 text-[10px]
        font-bold text-white
        ring-2 ring-surface
      "
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}
