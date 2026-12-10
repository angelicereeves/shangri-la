import {
  LayoutDashboard,
  ListChecks,
  History,
  ChartNoAxesCombined,
  Layers,
  Repeat,
} from "lucide-react";

export type GoalsView =
  | "overview"
  | "manage"
  | "history"
  | "statistics"
  | "organization"
  | "recurring";

interface GoalsNavigationProps {
  activeView: GoalsView;
  onChange: (view: GoalsView) => void;
}

const navigation = [
  {
    id: "overview",
    label: "Overview",
    icon: LayoutDashboard,
  },
  {
    id: "manage",
    label: "My Goals",
    icon: ListChecks,
  },
  {
    id: "organization",
    label: "Organization",
    icon: Layers,
  },
  {
    id: "recurring",
    label: "Recurring",
    icon: Repeat,
  },
  {
    id: "history",
    label: "History",
    icon: History,
  },
  {
    id: "statistics",
    label: "Statistics",
    icon: ChartNoAxesCombined,
  },
] as const;

export default function GoalsNavigation({
  activeView,
  onChange,
}: GoalsNavigationProps) {
  return (
    <nav
      aria-label="Goals views"
      className="grid grid-cols-2 gap-2 rounded-2xl border border-primary/10 bg-primary/5 p-2 sm:grid-cols-3 xl:grid-cols-6"
    >
      {navigation.map(({ id, label, icon: Icon }) => {
        const active = activeView === id;

        return (
          <button
            key={id}
            type="button"
            aria-current={active ? "page" : undefined}
            onClick={() => onChange(id)}
            className={`flex min-h-11 items-center justify-center gap-2 rounded-xl px-3 py-3 text-sm font-medium transition-colors ${
              active
                ? "bg-primary text-on-primary shadow-sm"
                : "text-muted hover:bg-primary/10 hover:text-primary"
            }`}
          >
            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
            {label}
          </button>
        );
      })}
    </nav>
  );
}
