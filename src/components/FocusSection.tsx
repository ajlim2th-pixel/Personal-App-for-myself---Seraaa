"use client";

import { useEffect, useRef, useState } from "react";
import type { Planner } from "@/hooks/usePlanner";
import type { FocusClock, Sound } from "@/hooks/useFocusClock";
import { useRecords } from "@/hooks/useRecords";
import { courseName } from "@/lib/courses";
import {
  courseList,
  dayShift,
  formatMinutes,
  type StudySession,
  type StudyCourse,
} from "@/lib/study";
import type { Book } from "./GradesSection";
import { Recall } from "./StudyTools";
import Habits from "./Habits";
import StudyPlan from "./StudyPlan";
import "./focus.css";

type Props = {
  planner: Planner;
  clock: FocusClock;
  tab: "Timer" | "Habits" | "Study plan";
};
const tabs = [
  ["Timer", "focus"],
  ["Habits", "habits"],
  ["Study plan", "study-plan"],
] as const;
export default function FocusSection({ planner, clock, tab }: Props) {
  return (
    <section className="focus-workspace phase-panel pointer-events-auto col-span-full">
      <Recall />
      <nav className="section-switch mb-4" aria-label="Focus sections">
        {tabs.map(([title, hash]) => (
          <a
            key={hash}
            href={"#" + hash}
            aria-current={tab === title ? "page" : undefined}
          >
            {title}
            {title === "Timer" && clock.round && (
              <span
                aria-label="Timer active"
                className="size-1.5 rounded-full bg-emerald-300"
              />
            )}
          </a>
        ))}
      </nav>
      {clock.error && (
        <p className="mb-2 text-amber-200" role="alert">
          {clock.error}
        </p>
      )}
      {tab === "Habits" ? (
        <Habits today={planner.today} />
      ) : (
        <Study planner={planner} clock={clock} tab={tab} />
      )}
    </section>
  );
}

function Study({ planner, clock, tab }: Props) {
  const books = useRecords<Book>("gradebooks");
  const courses = courseList(planner.week.slots ?? [], books.rows ?? {});
  const error = books.error || planner.week.error;
  if (error) return <p role="alert">{error}</p>;
  if (!books.rows || !planner.week.slots) return <p>Loading courses…</p>;
  if (tab === "Study plan")
    return <StudyPlan courses={courses} planner={planner} clock={clock} />;
  return (
    <div className="focus-columns">
      <Timer courses={courses} clock={clock} />
      <Statistics today={planner.today} courses={courses} />
    </div>
  );
}

function Timer({
  clock,
  courses,
}: {
  clock: FocusClock;
  courses: StudyCourse[];
}) {
  const { round, done } = clock;
  const [subject, choose] = useState(round?.subject ?? "Personal");
  const [minutes, setMinutes] = useState(
    String(round && !round.rest ? round.minutes : 25),
  );
  const [now, tick] = useState(() => Date.now());
  const dialog = useRef<HTMLDialogElement>(null);
  const ownsFullscreen = useRef(false);
  function releaseScreen() {
    if (
      ownsFullscreen.current &&
      document.fullscreenElement === document.documentElement
    )
      void document.exitFullscreen().catch(() => {});
    ownsFullscreen.current = false;
  }
  useEffect(() => () => releaseScreen(), []);
  useEffect(() => {
    if (!round?.end) return;
    const update = () => tick(Date.now());
    update();
    const interval = setInterval(update, 250);
    document.addEventListener("visibilitychange", update);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", update);
    };
  }, [round]);
  const total = round?.minutes ?? Number(minutes);
  const valid = Number.isInteger(total) && total > 0 && total <= 180;
  const seconds = round
    ? Math.min(
        round.minutes * 60,
        Math.max(
          0,
          Math.ceil((round.end ? round.end - now : round.left) / 1000),
        ),
      )
    : valid
      ? total * 60
      : 0;
  const label =
    String(Math.floor(seconds / 60)).padStart(2, "0") +
    ":" +
    String(seconds % 60).padStart(2, "0");
  const restLength = clock.count && clock.count % 4 === 0 ? 15 : 5;
  const active = round?.subject ?? subject;
  const name =
    courses.find((c) => c.subject === active)?.title ?? courseName(active);
  const display = (
    <>
      <div className="focus-dial">
        <svg
          viewBox="0 0 220 220"
          aria-hidden="true"
          fill="none"
          strokeWidth="5"
        >
          <circle cx="110" cy="110" r="100" stroke="var(--cc-rule)" />
          <circle
            cx="110"
            cy="110"
            r="100"
            pathLength="100"
            strokeDasharray="100"
            strokeDashoffset={
              valid ? 100 - (seconds / (total * 60)) * 100 : 100
            }
            strokeLinecap="round"
            stroke={round?.rest ? "#85d5ff" : "var(--cc-accent)"}
          />
          <circle
            cx="110"
            cy="110"
            r="90"
            pathLength="120"
            strokeDasharray=".25 1.75"
            stroke="var(--cc-muted)"
            strokeWidth="3"
          />
        </svg>
        <div>
          <p className="metric-label">
            {round?.rest ? "Break" : round ? "Focus" : "Study timer"}
          </p>
          <strong role="timer">{label}</strong>
          <p className="text-xs text-emerald-100/70">
            {round
              ? round.end
                ? "In progress"
                : "Paused"
              : done
                ? "Complete"
                : "Ready"}
          </p>
        </div>
      </div>
      {round && (
        <strong className="text-center">
          {round.rest ? "Take a breather" : name}
        </strong>
      )}
      {done && (
        <p role="status" className="text-center text-emerald-200">
          {done === "study"
            ? "Session complete · Time for a break"
            : "Break complete · Ready to study?"}
        </p>
      )}
      <div className="flex w-full max-w-sm flex-wrap justify-center gap-2">
        {round ? (
          <>
            <button className="save flex-1" onClick={clock.toggle}>
              {round.end ? "Pause" : "Resume"}
            </button>
            <button className="outline-btn" onClick={clock.reset}>
              {round.rest ? "Skip break" : "Reset"}
            </button>
          </>
        ) : (
          <>
            <button
              className="save flex-1"
              disabled={!valid || !clock.ready}
              onClick={() => clock.start(subject, Number(minutes))}
            >
              Start focus
            </button>
            <button
              className="outline-btn"
              disabled={!clock.ready}
              onClick={() => clock.start(subject, restLength, true)}
            >
              {restLength} min break
            </button>
          </>
        )}
      </div>
    </>
  );
  return (
    <article className="glass-card focus-timer">
      <header className="flex w-full items-center justify-between gap-2">
        <h2 className="text-lg font-bold">Pomodoro</h2>
        <button
          className="outline-btn"
          onClick={() => {
            dialog.current?.showModal();
            if (!document.fullscreenElement && document.fullscreenEnabled) {
              ownsFullscreen.current = true;
              void document.documentElement.requestFullscreen().catch(() => {
                ownsFullscreen.current = false;
              });
            }
          }}
        >
          Full screen
        </button>
      </header>
      <div className="focus-stage">
        {display}
        {round && !round.rest && (
          <div className="study-mascot" aria-hidden="true">
            <span />
          </div>
        )}
      </div>
      {!round && (
        <div className="grid w-full gap-3">
          <label>
            Subject
            <select value={subject} onChange={(e) => choose(e.target.value)}>
              <option value="Personal">Personal</option>
              {courses.map((c) => (
                <option key={c.subject} value={c.subject}>
                  {c.title}
                </option>
              ))}
              {subject !== "Personal" &&
                !courses.some((c) => c.subject === subject) && (
                  <option value={subject}>{name}</option>
                )}
            </select>
          </label>
          <div className="flex items-end gap-2">
            {[25, 45, 60].map((n) => (
              <button
                key={n}
                className="outline-btn flex-1"
                aria-pressed={n === total}
                onClick={() => setMinutes(String(n))}
              >
                {n}m
              </button>
            ))}
            <label className="w-24">
              Minutes
              <input
                type="number"
                inputMode="numeric"
                min="1"
                max="180"
                value={minutes}
                onChange={(e) => setMinutes(e.target.value)}
              />
            </label>
          </div>
          {!valid && <p role="alert">Choose 1–180 whole minutes.</p>}
        </div>
      )}
      {!round?.rest && (
        <label className="w-full">
          Ambient sound
          <select
            value={clock.sound}
            onChange={(e) => clock.changeSound(e.target.value as Sound)}
          >
            <option>Off</option>
            <option>Rain</option>
            <option>Brown noise</option>
          </select>
        </label>
      )}
      <p className="muted">
        Completed focus sessions are logged automatically. After four rounds,
        take a 15-minute break.
      </p>
      <dialog
        ref={dialog}
        className="focus-zen"
        aria-label="Full screen timer"
        onClose={releaseScreen}
      >
        <div className="focus-stage">
          {display}
          <button
            className="outline-btn"
            onClick={() => dialog.current?.close()}
          >
            Exit full screen
          </button>
        </div>
      </dialog>
    </article>
  );
}

function Statistics({
  today,
  courses,
}: {
  today: string;
  courses: StudyCourse[];
}) {
  const sessions = useRecords<StudySession>("studySessions");
  if (sessions.error) return <p role="alert">{sessions.error}</p>;
  if (!sessions.rows) return <p>Loading sessions…</p>;
  const week = Array.from({ length: 7 }, (_, i) => dayShift(today, i - 6));
  const rows = Object.values(sessions.rows)
    .filter((s) => week.includes(s.date))
    .sort((a, b) => b.finished - a.finished);
  const daily = week.map((d) =>
    rows.reduce((sum, s) => sum + (s.date === d ? s.minutes : 0), 0),
  );
  const max = Math.max(1, ...daily);
  const subjects = new Map<string, number>();
  const title = (subject: string) =>
    courses.find((c) => c.subject === subject)?.title ?? courseName(subject);
  for (const s of rows)
    subjects.set(s.subject, (subjects.get(s.subject) ?? 0) + s.minutes);
  return (
    <article className="glass-card">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold">Study time</h2>
        <span className="muted">{sessions.sync}</span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div className="well">
          <p className="metric-label">Today</p>
          <strong className="text-2xl text-emerald-200">
            {formatMinutes(daily[6])}
          </strong>
        </div>
        <div className="well">
          <p className="metric-label">Last 7 days</p>
          <strong className="text-2xl text-emerald-200">
            {formatMinutes(daily.reduce((a, b) => a + b, 0))}
          </strong>
        </div>
      </div>
      <div className="study-bars">
        {week.map((day, i) => (
          <div key={day} title={day + " · " + formatMinutes(daily[i])}>
            <span>{daily[i] || "–"}</span>
            <div>
              <i style={{ height: (daily[i] / max) * 100 + "%" }} />
            </div>
            <span>
              {
                ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"][
                  new Date(day).getUTCDay()
                ]
              }
            </span>
          </div>
        ))}
      </div>
      <p className="muted">
        Minutes per day · {rows.length} completed{" "}
        {rows.length === 1 ? "session" : "sessions"} in the last 7 days
      </p>
      <h3 className="font-semibold">By subject · Last 7 days</h3>
      {!rows.length && (
        <p className="muted">
          Finish your first focus session to see your breakdown.
        </p>
      )}
      {[...subjects]
        .sort((a, b) => b[1] - a[1])
        .map(([key, n]) => (
          <div
            className="flex justify-between gap-2 border-t border-emerald-300/15 pt-3"
            key={key}
          >
            {title(key)}
            <strong className="shrink-0 text-emerald-200">
              {formatMinutes(n)}
            </strong>
          </div>
        ))}
    </article>
  );
}
