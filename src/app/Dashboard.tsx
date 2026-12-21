"use client";

import { lazy, Suspense, useEffect, useState } from "react";
import { isWorkspaceOwner, getClientAuth } from "@/lib/firebase";
import { Today, Agenda } from "@/components/Campus";
import CalendarSection from "@/components/CalendarSection";
import ExpensesSection from "@/components/ExpensesSection";
import FocusSection from "@/components/FocusSection";
import GradesSection from "@/components/GradesSection";
import AttendanceSection from "@/components/AttendanceSection";
import FloatingNav, {
  AcademicNav,
  views,
  type Tab,
} from "@/components/FloatingNav";
import OutputsSection from "@/components/OutputsSection";
import OverviewSummary from "@/components/OverviewSummary";
import ReminderBanner from "@/components/ReminderBanner";
import ScheduleSection from "@/components/ScheduleSection";
import SeraaaDeskbot from "@/components/SeraaaDeskbot";
import SpaceBackground from "@/components/SpaceBackground";
import WeeklyTimetable from "@/components/WeeklyTimetable";
import type { Preferences } from "@/components/Library";
import {
  clockLabel,
  schoolDateLabel,
  schoolInstant,
  weekdays,
} from "@/data/schedule";
import { usePlanner, type Planner } from "@/hooks/usePlanner";
import { useFocusClock } from "@/hooks/useFocusClock";
import { useRecords } from "@/hooks/useRecords";
import "./mobile.css";
import "./notes.css";
import { ClockContext } from "@/components/StudyClock";
import "./student.css";
import "./kitty.css";
import "./workspace.css";
import {
  KittyAccount,
  KittyTheme,
  KittySwitch,
  KittyArt,
  useKitty,
  KittyLoader,
} from "@/components/KittyTheme";

const Library = lazy(() => import("@/components/Library"));
const NotesSection = lazy(() => import("@/components/NotesSection"));

function CompactWeek({ planner }: { planner: Planner }) {
  const [editing, setEditing] = useState(false);
  const { slots, error } = planner.week;
  const today = new Date(planner.today + "T00:00:00Z").getUTCDay();
  const days = [1, 2, 3, 4, 5, 6];
  if (slots?.some((s) => s.day === 0)) days.push(0);
  return (
    <article className="glass-card compact-week pointer-events-auto">
      <div className="week-tools">
        <span>Manila time</span>
        <button
          type="button"
          aria-expanded={editing}
          onClick={() => setEditing(!editing)}
        >
          {editing ? "Back to week" : "Manage classes"}
        </button>
      </div>
      {editing ? (
        <ScheduleSection planner={planner} />
      ) : (
        <>
          {error && <p role="alert">{error}</p>}
          {!slots && !error && <p role="status">Loading classes…</p>}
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
                  .filter((s) => s.day === day)
                  .sort((a, b) => a.start.localeCompare(b.start));
                const label = (
                  <th scope="rowgroup" rowSpan={classes.length || 1}>
                    <abbr title={weekdays[day]}>
                      {weekdays[day].slice(0, 3)}
                    </abbr>
                  </th>
                );
                return (
                  <tbody key={day} data-today={today === day}>
                    {!classes.length && (
                      <tr>
                        {label}
                        <td colSpan={2}>
                          {day === 6 ? "Free / Study Day" : "No classes"}
                        </td>
                      </tr>
                    )}
                    {classes.map((s, i) => {
                      const live =
                        today === day &&
                        planner.now >= schoolInstant(planner.today, s.start) &&
                        planner.now < schoolInstant(planner.today, s.end);
                      return (
                        <tr key={s.id} aria-current={live ? "time" : undefined}>
                          {i === 0 && label}
                          <td>
                            <strong>{s.subject}</strong>
                            {s.section && <small> {s.section}</small>}
                          </td>
                          <td>
                            {clockLabel(s.start)} – {clockLabel(s.end)}
                          </td>
                        </tr>
                      );
                    })}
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
  const memberKitty = useKitty();
  const planner = usePlanner(),
    clock = useFocusClock();
  const settings = useRecords<Preferences>("preferences"),
    prefs = settings.rows?.dashboard;
  const kitty = isWorkspaceOwner() ? prefs?.ownerKitty === true : memberKitty;
  const [route, setRoute] = useState<string | null>(null);
  useEffect(() => {
    const sync = () => setRoute(location.hash.slice(1));
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  const raw = route || "",
    hash = raw.toLowerCase();
  const page = hash === "more" ? "projects" : hash;
  const focus =
    hash === "habits"
      ? "Habits"
      : hash === "study-plan"
        ? "Study plan"
        : "Timer";
  const wallet =
    hash === "wallet-plan"
      ? "Plan"
      : hash === "wallet-insights"
        ? "Insights"
        : "Accounts";
  const view: Tab =
    hash === "notes" || hash.startsWith("notes/")
      ? "Notes"
      : [
            "projects",
            "archive",
            "settings",
            "reports",
            "last-week",
            "search",
          ].includes(page)
        ? "More"
        : focus !== "Timer" || hash === "study"
          ? "Focus"
          : wallet !== "Accounts" || hash === "wallet"
            ? "Expenses"
            : (views.find((v) => v.toLowerCase() === hash) ?? "Overview");
  let id = "";
  if (view === "Notes") {
    try {
      id = decodeURIComponent(raw.slice(6));
    } catch {
      id = "";
    }
  }
  useEffect(() => {
    window.scrollTo(0, 0);
    function keys(e: KeyboardEvent) {
      if (
        view === "Notes" ||
        e.defaultPrevented ||
        e.isComposing ||
        e.shiftKey ||
        e.altKey
      )
        return;
      if (
        e.target instanceof Element &&
        e.target.closest("input,textarea,select,[contenteditable],dialog,aside")
      )
        return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        location.hash = "notes/find";
      }
    }
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, [route, view]);
  const hidden =
    !settings.rows ||
    (prefs?.hidden ?? sessionStorage.getItem("shared") === "yes");
  return (
    <KittyAccount.Provider value={kitty}>
      {kitty && (
        <KittyTheme
          prefs={prefs}
          loading={!settings.rows && !settings.error}
          companion={view !== "Notes"}
        />
      )}
      {!kitty && prefs?.motion !== "Off" && (
        <SpaceBackground mode={prefs?.motion === "Dim" ? "dim" : "auto"} />
      )}
      <div
        className="shell pointer-events-none relative z-10"
        data-view={view}
        data-theme={kitty ? undefined : prefs?.theme}
        data-layout={prefs?.layout}
        data-first={prefs?.first}
      >
        <main className="view-enter">
          {view !== "Calendar" && view !== "Notes" && (
            <header className="dashboard-heading">
              <div>
                <h1 className="view-title">
                  {view === "Expenses" ? "Wallet" : view}
                </h1>
                <p className="dashboard-date">
                  {view === "Overview" && (prefs?.greeting || !isWorkspaceOwner()) && (
                    <span>
                      {prefs?.greeting ||
                        "Welcome, " +
                          (getClientAuth().currentUser?.displayName || "friend")}
                    </span>
                  )}
                  {schoolDateLabel(planner.now)}
                </p>
              </div>
              {kitty && view === "Overview" && <KittyArt />}
              <div className="pointer-events-auto">
                <ReminderBanner planner={planner} bell />
              </div>
            </header>
          )}
          {view === "Notes" && (
            <div hidden>
              <ReminderBanner planner={planner} bell />
            </div>
          )}
          <AcademicNav active={view} />
          <div className="bento-grid">
            {view === "More" && (
              <Suspense fallback={<p>Loading…</p>}>
                <div className="student-card col-span-full">
                  <a href="#wallet">Wallet</a>
                  <a href="#reports">Weekly report</a>
                  <a href="#settings">Settings</a>
                </div>
                <Library page={page} planner={planner} settings={settings} />
              </Suspense>
            )}
            {view === "Focus" && (
              <FocusSection planner={planner} clock={clock} tab={focus} />
            )}
            {view === "Attendance" && <AttendanceSection planner={planner} />}
            {view === "Overview" && (
              <>
                <Today planner={planner} />
                <OverviewSummary
                  wallets={settings.rows?.wallets}
                  hidden={hidden}
                  planner={planner}
                />
              </>
            )}
            {view === "Expenses" && (
              <ExpensesSection today={planner.today} tab={wallet} />
            )}
            {view === "Calendar" && (
              <>
                <Agenda planner={planner} />
                <CalendarSection planner={planner} />
              </>
            )}
            {view === "Schedule" && (
              <>
                <Agenda planner={planner} />
                <CompactWeek planner={planner} />
                <div className="wide-week">
                  <WeeklyTimetable planner={planner} />
                </div>
              </>
            )}
            {view === "Grades" && <GradesSection planner={planner} />}
            {view === "Outputs" && <OutputsSection planner={planner} />}
            {route !== null && (
              <Suspense
                fallback={
                  kitty && view === "Notes" ? (
                    settings.rows || settings.error ? (
                      <KittyLoader />
                    ) : null
                  ) : (
                    <p className="col-span-full">Loading notes…</p>
                  )
                }
              >
                <ClockContext.Provider value={clock}>
                  <NotesSection
                    page={view === "Notes" ? id : null}
                    idle={view !== "Notes" && view !== "Overview"}
                  />
                </ClockContext.Provider>
              </Suspense>
            )}
          </div>
        </main>
      </div>
      <FloatingNav
        active={view}
        appearance={kitty && <KittySwitch dark={!!prefs?.kittyDark} />}
      />
      {isWorkspaceOwner() && (
        <SeraaaDeskbot
          clock={clock}
          privacy={hidden}
          planner={planner}
          view={view === "Notes" ? "More" : view}
        />
      )}
    </KittyAccount.Provider>
  );
}
