"use client";

import { useState } from "react";
import type { Planner } from "@/hooks/usePlanner";
import { useRecords } from "@/hooks/useRecords";
import { php, type FinanceEntry } from "@/hooks/useFinance";
import {
  dayShift,
  formatMinutes,
  type StudySession,
  type Habit,
} from "@/lib/study";
import { courseList } from "@/lib/study";
import { highlights, monday, summarize } from "@/lib/weekly";
import { courseName } from "@/lib/courses";
import type { RecordRow } from "./AttendanceSection";
import type { Book } from "./GradesSection";
import "./weekly.css";

const short = new Intl.DateTimeFormat("en-PH", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});
function period(from: string, to: string) {
  return (
    short.format(new Date(from)) +
    (from.slice(0, 4) !== to.slice(0, 4) ? ", " + from.slice(0, 4) : "") +
    " – " +
    short.format(new Date(to)) +
    ", " +
    to.slice(0, 4)
  );
}
export default function WeeklyReport({
  planner,
  previous,
}: {
  planner: Planner;
  previous: boolean;
}) {
  const current = monday(planner.today);
  const [selected, select] = useState(previous ? dayShift(current, -7) : "");
  const start = selected || current;
  function move(date: string) {
    select(date === current ? "" : date);
  }
  return (
    <section className="weekly">
      <header className="week-heading">
        <div>
          <p className="metric-label">Weekly report · Manila</p>
          <h2 aria-live="polite">{period(start, dayShift(start, 6))}</h2>
        </div>
        <div className="week-actions">
          <button
            className="well"
            aria-label="Previous week"
            onClick={() => move(dayShift(start, -7))}
          >
            ‹
          </button>
          <button className="well" onClick={() => move(current)}>
            This week
          </button>
          <button
            className="well"
            aria-label="Next week"
            disabled={start >= current}
            onClick={() => move(dayShift(start, 7))}
          >
            ›
          </button>
        </div>
      </header>
      <Report key={start} planner={planner} start={start} />
    </section>
  );
}

function Report({ planner, start }: { planner: Planner; start: string }) {
  const from = dayShift(start, -7);
  const end = dayShift(start, 6);
  const through = planner.today < end ? planner.today : end;
  const notes = useRecords<{ title: string; updatedAt: number }>("noteIndex");
  const finance = useRecords<FinanceEntry>("expenses", from, through);
  const attendance = useRecords<RecordRow>("attendance", from, through);
  const sessions = useRecords<StudySession>("studySessions", from, through);
  const habits = useRecords<Habit>("habits");
  const books = useRecords<Book>("gradebooks");
  const sources = [finance, attendance, sessions, habits, books];
  const error = planner.outputs.error || sources.find((s) => s.error)?.error;
  if (error)
    return (
      <p role="alert" className="well text-amber-200">
        Could not load your report. {error}
      </p>
    );
  if (
    !planner.outputs.items ||
    !finance.rows ||
    !attendance.rows ||
    !sessions.rows ||
    !habits.rows ||
    !books.rows
  )
    return <p role="status">Gathering this week’s records…</p>;
  const data = {
    outputs: planner.outputs.items,
    finance: Object.values(finance.rows),
    attendance: Object.values(attendance.rows),
    sessions: Object.values(sessions.rows),
    habits: Object.values(habits.rows),
    books: Object.values(books.rows),
  };
  const w = summarize(data, start, through);
  const prior = summarize(data, from, dayShift(through, -7));
  const peak = Math.max(1, ...w.daily.map((d) => d.minutes));
  const diff = w.minutes - prior.minutes;
  const spend = w.money.spent - prior.money.spent;
  const first = w.due.find((o) => o.status !== "Done");
  const summary = highlights(w);
  const weak = courseList(planner.week.slots || [], books.rows)
    .filter((x) => x.rate !== null && x.rate < x.goal)
    .sort((a, b) => a.rate! - b.rate!)[0];
  const recent = Object.entries(notes.rows || {}).sort(
    ([, a], [, b]) => b.updatedAt - a.updatedAt,
  )[0];
  const partial = through !== end;
  const cached = sources.some((s) => s.sync !== "Synced");
  const money = w.money.income || w.money.spent;
  return (
    <>
      <article className="glass-card student-card">
        <h3>Next actions</h3>
        {first && <a href="#outputs">Finish {first.title}</a>}
        {weak && (
          <a href="#study-plan">
            Study {weak.title} · {weak.rate?.toFixed(1)}% weighted
          </a>
        )}
        {recent && (
          <a href={"#notes/" + recent[0]}>
            Review {recent[1].title || "recent note"}
          </a>
        )}
        <a href="#habits">Set a weekly goal</a>
      </article>
      <article className="glass-card week-overview">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3>{partial ? "Week so far" : "Week in review"}</h3>
          <span className="muted">
            {cached
              ? "Cached or pending data · totals may change"
              : "Through " + short.format(new Date(through))}
          </span>
        </div>
        <p>
          {summary.slice(0, 2).join(" ") ||
            (money
              ? "Your wallet activity is summarized below."
              : "No records for this period yet.")}
        </p>
        {first && (
          <a href="#outputs">
            {through === planner.today
              ? "Next unfinished output"
              : "Still unfinished"}{" "}
            · {first.title}
          </a>
        )}
        {!first && w.possible > 0 && w.checked < w.possible && (
          <a href="#habits">Review habit check-ins</a>
        )}
        <div className="week-stats">
          <div className="well">
            <p className="metric-label">Outputs done</p>
            <b>{w.due.length ? w.done + " / " + w.due.length : "—"}</b>
            <small>By due date</small>
          </div>
          <div className="well">
            <p className="metric-label">Attendance</p>
            <b>{w.marked ? w.attended + " / " + w.marked : "—"}</b>
            <small>Late counts as attended</small>
          </div>
          <div className="well">
            <p className="metric-label">Mean score</p>
            <b>
              {w.average === null ? "—" : Number(w.average.toFixed(1)) + "%"}
            </b>
            <small>
              {w.assessments} {w.assessments === 1 ? "score" : "scores"} ·
              unweighted
            </small>
          </div>
          <div className="well">
            <p className="metric-label">Habits</p>
            <b>
              {w.possible
                ? Math.round((100 * w.checked) / w.possible) + "%"
                : "—"}
            </b>
            <small>
              {w.checked} of {w.possible} check-ins
            </small>
          </div>
        </div>
        <details className="week-details">
          <summary>How these totals work</summary>
          <p>
            Outputs count by due date and current status. {w.finished}{" "}
            {w.finished === 1 ? "output has" : "outputs have"} a recorded
            completion date in this period. Older entries may only have a due
            date.
          </p>
          <p>
            Attendance excludes excused and unmarked classes. Each score counts
            equally here. Grades uses your course weights.
          </p>
        </details>
      </article>
      <div className="week-split">
        <article className="glass-card">
          <div>
            <p className="metric-label">Focus time</p>
            <strong>{formatMinutes(w.minutes)}</strong>
          </div>
          <p className="muted">
            {diff
              ? formatMinutes(Math.abs(diff)) + (diff > 0 ? " more" : " less")
              : "Same duration"}{" "}
            vs. the same days the week before
          </p>
          <div className="week-chart">
            {w.daily.map((d, i) => (
              <div key={d.date}>
                <small>{d.date > through ? "–" : d.minutes}</small>
                <div>
                  <span style={{ height: (100 * d.minutes) / peak + "%" }} />
                </div>
                <small>{["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"][i]}</small>
              </div>
            ))}
          </div>
          <p className="muted">Minutes per day</p>
          {w.byCourse.map(([subject, n]) => (
            <div key={subject} className="week-line">
              <span>{courseName(subject)}</span>
              <b>{formatMinutes(n)}</b>
            </div>
          ))}
          <a href="#focus">Open Focus</a>
        </article>
        <article className="glass-card">
          <div>
            <p className="metric-label">Net cash flow</p>
            <strong>{php(w.net)}</strong>
          </div>
          <p className="muted">
            {spend
              ? php(Math.abs(spend)) +
                (spend > 0 ? " more spent" : " less spent")
              : "Same spending"}{" "}
            vs. the same days the week before
          </p>
          <div className="week-line">
            Income<b>{php(w.money.income)}</b>
          </div>
          <div className="week-line">
            Expenses<b>{php(w.money.spent)}</b>
          </div>
          {w.money.categories.map(([name, cents]) => (
            <div key={name}>
              <div className="flex flex-wrap justify-between gap-2 capitalize">
                <span>{name}</span>
                <b>{php(cents)}</b>
              </div>
              <progress aria-label={name} max={w.money.spent} value={cents} />
            </div>
          ))}
          <p className="muted">
            Income minus purchases. Balance adjustments and SPayLater repayments
            are excluded.
          </p>
          <a href="#wallet-insights">Open Wallet Insights</a>
        </article>
      </div>
    </>
  );
}
