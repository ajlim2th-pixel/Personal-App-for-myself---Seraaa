"use client";
import { useState } from "react";
import { saveActivity, type Planner } from "@/hooks/usePlanner";
import type { FocusClock } from "@/hooks/useFocusClock";
import { clockLabel, schoolDateLabel, schoolInstant } from "@/data/schedule";
import { courseName } from "@/lib/courses";
import {
  dayShift,
  suggest,
  type StudyCourse,
  type Suggestion,
} from "@/lib/study";

export default function StudyPlan({
  courses,
  planner,
  clock,
}: {
  courses: StudyCourse[];
  planner: Planner;
  clock: FocusClock;
}) {
  const [offset, setOffset] = useState(0);
  const [from, start] = useState("08:00");
  const [until, end] = useState("21:00");
  const [length, duration] = useState(25);
  const [issue, report] = useState("");
  const [busy, setBusy] = useState(false);
  const date = dayShift(planner.today, offset);
  const error =
    planner.week.error || planner.outputs.error || planner.activities.error;
  if (error) return <p role="alert">{error}</p>;
  if (
    !planner.outputs.items ||
    !planner.activities.items ||
    !planner.week.slots
  )
    return <p>Loading your calendar…</p>;
  const valid = !!from && !!until && from < until;
  const picks = valid
    ? suggest(
        date,
        planner.now,
        planner.week.slots,
        planner.agenda,
        courses,
        from,
        until,
        length,
      )
    : [];
  const booked = planner.activities.items.filter(
    (a) =>
      a.when.startsWith(date) &&
      a.title.startsWith("Study · ") &&
      a.status !== "Done",
  );
  const title = (subject: string) =>
    courses.find((c) => c.subject === subject)?.title ?? courseName(subject);
  async function reserve(s: Suggestion) {
    if (busy) return;
    report("");
    if (schoolInstant(date, s.start) < Date.now() - 60000) {
      report("That block has already started. Choose a later time.");
      return;
    }
    setBusy(true);
    try {
      await saveActivity({
        title: s.title,
        when: date + "T" + s.start,
        end: s.end,
        subject: s.subject,
        category: "School / Lab",
        link: "",
        notes: s.reason,
        lead: 0,
      });
      report("Study block added to Calendar.");
    } catch (e) {
      report(e instanceof Error ? e.message : "Could not add the block.");
    } finally {
      setBusy(false);
    }
  }
  function begin(subject: string, minutes: number) {
    if (!clock.ready || clock.round) return;
    clock.start(subject, minutes);
    window.location.hash = "focus";
  }
  return (
    <div className="focus-columns">
      <article className="glass-card">
        <h2 className="text-lg font-bold">Study window</h2>
        <label>
          Day · Manila time
          <select
            value={offset}
            onChange={(e) => {
              setOffset(Number(e.target.value));
              report("");
            }}
          >
            {Array.from({ length: 7 }, (_, i) => (
              <option value={i} key={i}>
                {i === 0 ? "Today · " : ""}
                {schoolDateLabel(schoolInstant(dayShift(planner.today, i)))}
              </option>
            ))}
          </select>
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label>
            From
            <input
              type="time"
              value={from}
              onChange={(e) => start(e.target.value)}
            />
          </label>
          <label>
            Until
            <input
              type="time"
              value={until}
              onChange={(e) => end(e.target.value)}
            />
          </label>
        </div>
        <label>
          Block length
          <select
            value={length}
            onChange={(e) => duration(Number(e.target.value))}
          >
            {[15, 25, 45, 60, 90].map((n) => (
              <option key={n} value={n}>
                {n} minutes
              </option>
            ))}
          </select>
        </label>
        <p className="muted">
          Classes and calendar activities are blocked out, with 10 minutes
          between commitments. Activities without an end time reserve one hour.
        </p>
        <h3 className="font-semibold">On your calendar · {booked.length}</h3>
        {booked.map((b) => (
          <div className="well" key={b.id}>
            <strong>{b.title.slice(8)}</strong>
            <p className="muted">
              {clockLabel(b.when.slice(11))}
              {b.end ? " – " + clockLabel(b.end) : ""}
            </p>
            <a
              className="inline-flex min-h-11 items-center text-emerald-200 underline"
              href="#calendar"
            >
              Open calendar
            </a>
          </div>
        ))}
        {!booked.length && (
          <p className="muted">
            Your saved study blocks for this date will appear here.
          </p>
        )}
      </article>
      <article className="glass-card">
        <h2 className="text-lg font-bold">Suggested blocks</h2>
        <p className="muted">
          Overdue work and deadlines within 48 hours come first, followed by
          courses below your target. Saving a block recalculates the remaining
          suggestions.
        </p>
        {issue && (
          <p role="status" className="text-emerald-200">
            {issue}
          </p>
        )}
        {busy && <p role="status">Waiting for calendar sync…</p>}
        {clock.round && (
          <a href="#focus" className="text-emerald-200 underline">
            Return to active timer
          </a>
        )}
        {!valid ? (
          <p role="alert">Choose an end time after the start time.</p>
        ) : (
          !picks.length && (
            <p className="well">
              No matching blocks. Try a shorter session or a different day.
            </p>
          )
        )}
        {picks.map((s) => (
          <div key={s.start + s.title} className="well grid gap-2">
            <span className="font-semibold text-emerald-200">
              {clockLabel(s.start)} – {clockLabel(s.end)}
            </span>
            <strong>{s.title.slice(8)}</strong>
            {!s.title.startsWith("Study · Review ") && (
              <span>{title(s.subject)}</span>
            )}
            <p className="muted">{s.reason}</p>
            <div className="flex flex-wrap gap-2">
              <button
                className="save flex-1"
                disabled={busy}
                onClick={() => reserve(s)}
              >
                Add to calendar
              </button>
              <button
                className="outline-btn"
                disabled={!!clock.round || !clock.ready}
                onClick={() => begin(s.subject, s.minutes)}
              >
                Start now
              </button>
            </div>
          </div>
        ))}
      </article>
    </div>
  );
}
