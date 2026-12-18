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
const paths: Record<Tab, string> = {
  Overview: "M3 4h7v8H3z M14 4h7v5h-7z M14 13h7v7h-7z M3 16h7v4H3z",
  Expenses:
    "M20 8H5a2 2 0 0 1 0-4h13v4 M4 8v10a2 2 0 0 0 2 2h14V8 M20 12h-5v4h5",
  Calendar: "M4 6h16v14H4z M8 3v5 M16 3v5 M4 11h16 M8 15h2 M14 15h2",
  Schedule: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z M12 6v6l4 2",
  Outputs: "M5 3h10l4 4v14H5z M14 3v5h5 M8 14l2.5 2.5L16 11",
  Grades: "M2 8l10-5 10 5-10 5L2 8z M6 10v6c3 4 9 4 12 0v-6 M22 8v9",
  Attendance: "M5 5h14v16H5z M9 3h6v4H9z M8 14l3 3 5-6",
  Focus:
    "M3 9V3h6 M15 3h6v6 M21 15v6h-6 M9 21H3v-6 M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0",
  Notes: "M6 3h14v18H6z M3 7h5 M3 12h5 M3 17h5 M11 8h6 M11 12h5",
  More: "M4 12h.1 M12 12h.1 M20 12h.1 M6 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0 M14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0 M22 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0",
};
export function SectionIcon({ view, size = 18 }: { view: Tab; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[view]} />
    </svg>
  );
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
