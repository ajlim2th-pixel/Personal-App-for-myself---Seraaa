import {
  CalendarDays,
  ClipboardCheck,
  Clock3,
  Ellipsis,
  GraduationCap,
  LayoutDashboard,
  NotebookPen,
  Timer,
  UserRoundCheck,
  Wallet,
  type LucideIcon,
} from "lucide-react";

export const views = [
  "Overview",
  "Expenses",
  "Calendar",
  "Schedule",
  "Outputs",
  "Grades",
  "Attendance",
  "Focus",
  "More",
] as const;
export type View = (typeof views)[number];
export type Tab = View | "Notes";
const icons: Record<Tab, LucideIcon> = {
  Overview: LayoutDashboard,
  Expenses: Wallet,
  Calendar: CalendarDays,
  Schedule: Clock3,
  Outputs: ClipboardCheck,
  Grades: GraduationCap,
  Attendance: UserRoundCheck,
  Focus: Timer,
  Notes: NotebookPen,
  More: Ellipsis,
};

export function SectionIcon({ view, size = 19 }: { view: Tab; size?: number }) {
  const Icon = icons[view];
  return <Icon aria-hidden size={size} strokeWidth={1.85} />;
}

const academics = [
  "Calendar",
  "Schedule",
  "Outputs",
  "Grades",
  "Attendance",
] as const;
export function AcademicNav({ active }: { active: Tab }) {
  if (!academics.some((v) => v === active)) return null;
  return (
    <nav
      className="section-switch pointer-events-auto mb-4"
      aria-label="Academics"
    >
      {academics.map((v) => (
        <a
          key={v}
          href={"#" + v.toLowerCase()}
          aria-current={active === v ? "page" : undefined}
        >
          <SectionIcon view={v} />
          {v}
        </a>
      ))}
    </nav>
  );
}
const dock: Tab[] = [
  "Overview",
  "Expenses",
  "Calendar",
  "Schedule",
  "Outputs",
  "Focus",
  "Notes",
  "More",
];
export default function FloatingNav({
  active,
  appearance,
}: {
  active: Tab;
  appearance?: React.ReactNode;
}) {
  return (
    <div className="nav-dock">
      <nav className="student-dock nb-nav" aria-label="Mobile workspace">
        {(["Overview", "Notes", "Calendar", "Focus", "More"] as Tab[]).map(
          (v, i) => (
            <a
              key={v}
              href={"#" + v.toLowerCase()}
              className="nav-link"
              aria-current={
                v === active ||
                (i === 2 && academics.some((k) => k === active)) ||
                (i === 4 && active === "Expenses")
                  ? "page"
                  : undefined
              }
            >
              <SectionIcon view={v} />
              <span>{["Today", "Notes", "Planner", "Study", "More"][i]}</span>
            </a>
          ),
        )}
        {appearance}
      </nav>
      <nav className="nav-pill nb-nav" aria-label="Workspace views">
        {dock.map((v) => {
          const name =
            v === "Expenses" ? "Wallet" : v === "Focus" ? "Study" : v;
          const selected =
            active === v ||
            (v === "Schedule" &&
              (active === "Grades" || active === "Attendance"));
          return (
            <a
              key={v}
              className="nav-link"
              href={"#" + v.toLowerCase()}
              aria-label={name}
              title={name}
              aria-current={selected ? "page" : undefined}
            >
              <SectionIcon view={v} />
              <span>{name}</span>
            </a>
          );
        })}
        {appearance}
      </nav>
    </div>
  );
}
