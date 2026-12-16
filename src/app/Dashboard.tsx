"use client";

import { useEffect, useState } from "react";

import CalendarSection from "@/components/CalendarSection";
import ExpensesSection from "@/components/ExpensesSection";
import FocusSection from "@/components/FocusSection";
import { useFocusClock } from "@/hooks/useFocusClock";
import {lazy,Suspense} from "react";
import {useRecords} from "@/hooks/useRecords";
import type {Preferences} from "@/components/Library";
import GradesSection from "@/components/GradesSection";

import AttendanceSection from "@/components/AttendanceSection";
import FloatingNav, {
  AcademicNav,
  views,
  type View,
} from "@/components/FloatingNav";

import OutputsSection from "@/components/OutputsSection";
import OverviewSummary from "@/components/OverviewSummary";
import ReminderBanner from "@/components/ReminderBanner";
import ScheduleSection from "@/components/ScheduleSection";
import SeraaaDeskbot from "@/components/SeraaaDeskbot";
import SpaceBackground from "@/components/SpaceBackground";
import WeeklyTimetable from "@/components/WeeklyTimetable";

import {
  clockLabel,
  schoolDateLabel,
  schoolInstant,
  weekdays,
} from "@/data/schedule";

import {
  usePlanner,
  type Planner,
} from "@/hooks/usePlanner";

import "./mobile.css";

const Library=lazy(()=>import("@/components/Library"));
function CompactWeek({
  planner,
}: {
  planner: Planner;
}) {
  const [editing, setEditing] =
    useState(false);

  const { slots, error } = planner.week;

  const today = new Date(
    planner.today + "T00:00:00Z",
  ).getUTCDay();

  const days = [1, 2, 3, 4, 5, 6];

  if (
    slots?.some(
      (slot) => slot.day === 0,
    )
  ) {
    days.push(0);
  }

  return (
    <article className="glass-card compact-week pointer-events-auto">
      <div className="week-tools">
        <span>Manila time</span>

        <button
          type="button"
          aria-expanded={editing}
          onClick={() =>
            setEditing(!editing)
          }
        >
          {editing
            ? "Back to week"
            : "Manage classes"}
        </button>
      </div>

      {editing ? (
        <ScheduleSection planner={planner} />
      ) : (
        <>
          {error && (
            <p role="alert">
              {error}
            </p>
          )}

          {!slots && !error && (
            <p role="status">
              Loading classes…
            </p>
          )}

          {slots && (
            <table aria-label="Weekly class schedule in Manila time">
              <thead>
                <tr>
                  <th scope="col">Day</th>
                  <th scope="col">Subject</th>
                  <th scope="col">Time</th>
                </tr>
              </thead>

              {days.map((day) => {
                const classes = slots
                  .filter(
                    (slot) => slot.day === day,
                  )
                  .sort((a, b) =>
                    a.start.localeCompare(
                      b.start,
                    ),
                  );

                const label = (
                  <th
                    scope="rowgroup"
                    rowSpan={
                      classes.length || 1
                    }
                  >
                    <abbr title={weekdays[day]}>
                      {weekdays[day].slice(0, 3)}
                    </abbr>
                  </th>
                );

                return (
                  <tbody
                    key={day}
                    data-today={today === day}
                  >
                    {!classes.length && (
                      <tr>
                        {label}

                        <td colSpan={2}>
                          {day === 6
                            ? "Free / Study Day"
                            : "No classes"}
                        </td>
                      </tr>
                    )}

                    {classes.map(
                      (slot, index) => {
                        const live =
                          today === day &&
                          planner.now >=
                            schoolInstant(
                              planner.today,
                              slot.start,
                            ) &&
                          planner.now <
                            schoolInstant(
                              planner.today,
                              slot.end,
                            );

                        return (
                          <tr
                            key={slot.id}
                            aria-current={
                              live
                                ? "time"
                                : undefined
                            }
                          >
                            {index === 0 &&
                              label}

                            <td>
                              <strong>
                                {slot.subject}
                              </strong>

                              {slot.section && (
                                <small>
                                  {" "}
                                  {slot.section}
                                </small>
                              )}
                            </td>

                            <td>
                              {clockLabel(
                                slot.start,
                              )}

                              {" – "}

                              {clockLabel(
                                slot.end,
                              )}
                            </td>
                          </tr>
                        );
                      },
                    )}
                  </tbody>
                );
              })}
            </table>
          )}
        </>
      )}
    </article>
  );
}

export default function Dashboard() {
  const planner = usePlanner();
  const clock = useFocusClock();
  const settings=useRecords<Preferences>("preferences");
  const prefs=settings.rows?.dashboard;
  const [page,setPage]=useState("notes");
  useEffect(()=>{
    function keys(e:KeyboardEvent){
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="k"){
        e.preventDefault();
        window.location.hash="search";
        document.getElementById("library-search")?.focus();
      }
    }
    window.addEventListener("keydown",keys);
    return ()=>window.removeEventListener("keydown",keys);
  },[]);
  const [focusTab, setFocusTab] = useState<"Timer" | "Habits" | "Study plan">("Timer");

  const [view, setView] =
    useState<View>("Overview");

  const [walletTab, setWalletTab] = useState<"Accounts" | "Insights" | "Plan">("Accounts");
  useEffect(() => {
    function syncView() {
      const hash = window.location.hash
        .slice(1)
        .toLowerCase();

      if(["more","archive","notes","projects","settings","search","reports","last-week"].includes(hash)){
        setPage(hash==="more"?"notes":hash);setView("More");return;
      }
      const focus = hash === "habits" ? "Habits" : hash === "study-plan" ? "Study plan" : "Timer";
      setFocusTab(focus);
      if (focus !== "Timer") {
        setView("Focus");
        return;
      }
      const selected = views.find(
        (item) =>
          item.toLowerCase() === hash,
      );

      const tab = hash === "wallet-plan" ? "Plan"
        : hash === "wallet-insights" ? "Insights" : "Accounts";
      setWalletTab(tab);
      setView(tab !== "Accounts" || hash === "wallet"
        ? "Expenses" : selected ?? "Overview");
    }

    syncView();

    window.addEventListener(
      "hashchange",
      syncView,
    );

    return () => {
      window.removeEventListener(
        "hashchange",
        syncView,
      );
    };
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [view, walletTab, focusTab,page]);

  return (
    <>
      {prefs?.motion!=="Off"&&<SpaceBackground mode={prefs?.motion==="Dim"?"dim":"auto"} />}

      <div
        className="shell pointer-events-none relative z-10"
        data-view={view}
        data-theme={prefs?.theme}
        data-layout={prefs?.layout}
        data-first={prefs?.first}
      >
        <main
          className="view-enter"
          key={view}
        >
          {view !== "Calendar" && (
            <header className="dashboard-heading">
              <div>
                <h1 className="view-title">
                  {view === "Expenses"
                    ? "Wallet"
                    : view==="More"?"More":view}
                </h1>

                <p className="metric-label">
                  {schoolDateLabel(
                    planner.now,
                  )}
                </p>
              </div>

              <div className="pointer-events-auto">
                <ReminderBanner
                  planner={planner}
                  bell
                />
              </div>
            </header>
          )}

          {view==="Overview"&&prefs?.greeting&&<p className="mb-4 text-emerald-200 break-words">{prefs.greeting}</p>}
          <AcademicNav active={view} />
          <div className="bento-grid">
            {view==="More"&&<Suspense fallback={<p className="col-span-full">Loading…</p>}><Library page={page} planner={planner} settings={settings}/></Suspense>}
            {view === "Focus" && <FocusSection planner={planner} clock={clock} tab={focusTab} />}
            {view === "Attendance" && <AttendanceSection planner={planner} />}
            {view === "Overview" && (
              <OverviewSummary hidden={!settings.rows||!!prefs?.hidden}
                planner={planner}
              />
            )}

            {view === "Expenses" && (
              <ExpensesSection today={planner.today} tab={walletTab} />
            )}

            {view === "Calendar" && (
              <CalendarSection
                planner={planner}
              />
            )}

            {view === "Schedule" && (
              <>
                <CompactWeek
                  planner={planner}
                />

                <div className="wide-week">
                  <WeeklyTimetable
                    planner={planner}
                  />
                </div>
              </>
            )}

            {view === "Grades" && (
              <GradesSection planner={planner} />
            )}

            {view === "Outputs" && (
              <OutputsSection
                planner={planner}
              />
            )}
          </div>
        </main>
      </div>

      <FloatingNav active={view} />

      <SeraaaDeskbot
        clock={clock}
        privacy={!settings.rows || !!prefs?.hidden}
        planner={planner}
        view={view}
      />
    </>
  );
}
