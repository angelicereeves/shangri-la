import {
  LayoutDashboard,
  Brain,
  BookOpen,
  Timer,
  Route,
  Sprout,
  Briefcase,
  Layers,
} from "lucide-react";

export const GROWTH_NAVIGATION = [
  {
    id: "overview",
    label: "Overview",
    icon: LayoutDashboard,
    description: "See your development journey at a glance.",
  },
  {
    id: "skills",
    label: "Skills",
    icon: Brain,
    description: "Build your abilities and track your proficiency.",
  },
  {
    id: "learning",
    label: "Learning",
    icon: BookOpen,
    description: "Organize learning resources and track your progress.",
  },
  {
    id: "practice",
    label: "Practice",
    icon: Timer,
    description: "Build experience through consistent practice.",
  },
  {
    id: "paths",
    label: "Development Paths",
    icon: Route,
    description: "Create structured plans for meaningful development.",
  },
  {
    id: "personal",
    label: "Personal",
    icon: Sprout,
    description: "Invest in your personal development.",
  },
  {
    id: "career",
    label: "Career",
    icon: Briefcase,
    description: "Explore opportunities and prepare for your future.",
  },
  {
    id: "organization",
    label: "Organization",
    icon: Layers,
    description: "Organize your growth with domains, categories, and tags.",
  },
] as const;

export type GrowthView =
  (typeof GROWTH_NAVIGATION)[number]["id"];

interface GrowthNavigationProps {
  activeView: GrowthView;
  onChange: (view: GrowthView) => void;
}

export default function GrowthNavigation({
  activeView,
  onChange,
}: GrowthNavigationProps) {
  return (
    <nav
      aria-label="Growth views"
      className="grid grid-cols-2 gap-2 rounded-2xl border border-primary/10 bg-primary/5 p-2 sm:grid-cols-4 2xl:grid-cols-8"
    >
      {GROWTH_NAVIGATION.map(({ id, label, icon: Icon }) => {
        const active = activeView === id;

        return (
          <button
            key={id}
            type="button"
            aria-current={active ? "page" : undefined}
            onClick={() => onChange(id)}
            className={`flex min-h-12 min-w-0 items-center justify-center gap-2 rounded-xl px-2 py-3 text-center text-sm font-medium transition-colors ${
              active
                ? "bg-primary text-on-primary shadow-sm"
                : "text-muted hover:bg-primary/10 hover:text-primary"
            }`}
          >
            <Icon
              className="h-4 w-4 shrink-0"
              aria-hidden="true"
            />
            <span>{label}</span>
          </button>
        );
      })}
    </nav>
  );
}
