"use client";

import { useEffect, useState } from "react";
import CalendarSection from "@/components/CalendarSection";
import ExpensesSection from "@/components/ExpensesSection";
import FloatingNav, { views, type View } from "@/components/FloatingNav";
import OutputsSection from "@/components/OutputsSection";
import OverviewSummary from "@/components/OverviewSummary";
import ReminderBanner from "@/components/ReminderBanner";
import SpaceBackground from "@/components/SpaceBackground";
import WeeklyTimetable from "@/components/WeeklyTimetable";
import { schoolDateLabel } from "@/data/schedule";
import { usePlanner } from "@/hooks/usePlanner";

export default function Dashboard() {
  const planner = usePlanner();
  const [view, setView] = useState<View>("Overview");

  useEffect(() => {
    function syncView() {
      const hash = window.location.hash.slice(1).toLowerCase();
      setView(views.find((item) => item.toLowerCase() === hash) ?? "Overview");
    }
    syncView();
    window.addEventListener("hashchange", syncView);
    return () => window.removeEventListener("hashchange", syncView);
  }, []);

  return (
    <>
      <SpaceBackground mode="auto" />
      <div className="shell pointer-events-none relative z-10">
        {view !== "Calendar" && <ReminderBanner planner={planner} />}

        <main key={view} className="view-enter">
          {view !== "Calendar" && (
            <div className="view-intro">
              <h1 className="view-title">{view}</h1>
              <p className="metric-label">{schoolDateLabel(planner.now)}</p>
            </div>
          )}

          <div className="bento-grid">
            {view === "Overview" && <OverviewSummary planner={planner} />}
            {view === "Expenses" && <ExpensesSection />}
            {view === "Calendar" && <CalendarSection planner={planner} />}
            {view === "Schedule" && <WeeklyTimetable planner={planner} />}
            {view === "Outputs" && <OutputsSection planner={planner} />}
          </div>
        </main>
      </div>
      <FloatingNav active={view} />
    </>
  );
}