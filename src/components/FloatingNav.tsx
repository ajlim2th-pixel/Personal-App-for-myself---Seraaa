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

const paths: Record<View, string> = {
  Overview: "M3 4h7v8H3z M14 4h7v5h-7z M14 13h7v7h-7z M3 16h7v4H3z",

  Expenses:
    "M20 8H5a2 2 0 0 1 0-4h13v4 M4 8v10a2 2 0 0 0 2 2h14V8 M20 12h-5v4h5",

  Calendar: "M4 6h16v14H4z M8 3v5 M16 3v5 M4 11h16 M8 15h2 M14 15h2",

  Schedule: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z M12 6v6l4 2",

  Outputs: "M5 3h10l4 4v14H5z M14 3v5h5 M8 14l2.5 2.5L16 11",

  Focus: "M9 3H5a2 2 0 0 0-2 2v4 M15 3h4a2 2 0 0 1 2 2v4 M21 15v4a2 2 0 0 1-2 2h-4 M9 21H5a2 2 0 0 1-2-2v-4 M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0",
  More:"M4 12h.1M12 12h.1M20 12h.1 M6 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0 M14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0 M22 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0",
  Attendance: "M5 5h14v16H5z M9 3h6v4H9z M8 14l3 3 5-6",
  Grades: "M2 8l10-5 10 5-10 5L2 8z M6 10v6c3 4 9 4 12 0v-6 M22 8v9",
};

export function SectionIcon({
  view,
  size = 18,
}: {
  view: View;
  size?: number;
}) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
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

const academics = ["Schedule", "Outputs", "Grades", "Attendance"] as const;
export function AcademicNav({ active }: { active: View }) {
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

export default function FloatingNav({ active }: { active: View }) {
  return (
    <div className="nav-dock">
      <nav aria-label="Workspace views" className="nav-pill">
        {(["Overview", "Expenses", "Calendar", "Schedule", "Focus", "More"] as const).map(
          (view) => (
            <a
              key={view}
              href={"#" + view.toLowerCase()}
              aria-current={
                active === view ||
                (view === "Schedule" && academics.some((v) => v === active))
                  ? "page"
                  : undefined
              }
              className="nav-link"
            >
              <SectionIcon view={view === "Schedule" ? "Grades" : view} />

              <span>
                {view === "Expenses"
                  ? "Wallet"
                  : view === "Schedule"
                    ? "Academics"
                    : view}
              </span>
            </a>
          ),
        )}
      </nav>
    </div>
  );
}
