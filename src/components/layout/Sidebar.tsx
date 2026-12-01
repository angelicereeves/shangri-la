import SidebarContent from "./SidebarContent";

export default function Sidebar() {
  return (
    <aside
      aria-label="Shangri-La sidebar"
      className="
        fixed inset-y-0 left-0 z-40
        hidden h-dvh
        w-[var(--sidebar-width)]
        lg:block
      "
    >
      <SidebarContent />
    </aside>
  );
}