"use client";
import { lecture } from "./Campus";
import { useState } from "react";
import { doc, setDoc, deleteDoc } from "firebase/firestore";
import { ownerCollection } from "@/lib/firebase";
import { courseId, courseName } from "@/lib/courses";
import { useRecords } from "@/hooks/useRecords";
import type { Planner } from "@/hooks/usePlanner";
import { clockLabel, weekdays } from "@/data/schedule";

const statuses = ["Present", "Late", "Absent", "Excused", "Cancelled"] as const;
type Mark = (typeof statuses)[number];
type Meeting = {
  date: string;
  subject: string;
  start: string;
  end: string;
  slot: string;
};
export type RecordRow = Meeting & { mark: Mark };

export default function AttendanceSection({ planner }: { planner: Planner }) {
  const [selected, setDate] = useState("");
  const date = selected || planner.today;
  const day = new Date(date + "T00:00:00Z").getUTCDay();
  const records = useRecords<RecordRow>("attendance");
  const limits = useRecords<{
    limit: number;
    late?: number;
    excused?: boolean;
  }>("attendanceLimits");
  const [issue, setIssue] = useState("");
  function save(task: Promise<void>) {
    setIssue("");
    task.catch((e) => setIssue(e.message));
  }
  const slots = planner.week.slots;
  const error = records.error || limits.error || planner.week.error;
  if (error)
    return (
      <p role="alert" className="col-span-full">
        {error}
      </p>
    );
  if (!records.rows || !limits.rows || !slots)
    return <p className="col-span-full">Loading attendance…</p>;
  const rows = records.rows;
  const history = Object.entries(rows).sort(
    ([, a], [, b]) =>
      b.date.localeCompare(a.date) || a.start.localeCompare(b.start),
  );
  const meetings = new Map<string, Meeting>();
  for (const slot of slots.filter(
    (s) =>
      s.day === day &&
      !(s as { cancelled?: string[] }).cancelled?.includes(date),
  )) {
    const { subject, start, end } = slot;
    meetings.set(date + "_" + encodeURIComponent(slot.id), {
      date,
      slot: slot.id,
      subject,
      start,
      end,
    });
  }
  for (const [id, row] of history) if (row.date === date) meetings.set(id, row);
  const courses = new Map(
    [...slots, ...Object.values(rows)].map((s) => [
      courseId(s.subject),
      s.subject,
    ]),
  );
  return (
    <section className="phase-panel pointer-events-auto col-span-full grid items-start gap-4 lg:grid-cols-2">
      <div className="grid min-w-0 gap-4">
        <article className="glass-card">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-bold">{weekdays[day]} classes</h2>
            <span className="muted">
              {records.sync === "Synced" ? limits.sync : records.sync}
            </span>
          </div>
          <div className="student-card grid gap-2">
            <label className="flex-1">
              Class date · Manila
              <input
                type="date"
                value={date}
                max={planner.today}
                onChange={(e) => {
                  if (e.target.value <= planner.today) setDate(e.target.value);
                }}
              />
            </label>
            <button
              className="px-2 text-emerald-200"
              onClick={() => setDate("")}
            >
              Today
            </button>
          </div>
          {issue && (
            <p role="alert" className="text-amber-200">
              {issue}
            </p>
          )}
          {!meetings.size && <p>No classes scheduled for this day.</p>}
          {Array.from(meetings)
            .sort(([, a], [, b]) => a.start.localeCompare(b.start))
            .map(([id, m]) => {
              const mark = rows[id]?.mark;
              const ref = doc(ownerCollection("attendance"), id);
              return (
                <fieldset
                  key={id}
                  className="min-w-0 border-t border-emerald-300/15 pt-3"
                >
                  <legend className="sr-only">
                    {courseName(m.subject)} {m.start}
                  </legend>
                  <h3 className="font-semibold">{courseName(m.subject)}</h3>
                  <p className="muted">
                    {clockLabel(m.start)} – {clockLabel(m.end)}
                  </p>
                  <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4">
                    {statuses.map((status) => (
                      <button
                        key={status}
                        aria-pressed={mark === status}
                        className={
                          "rounded-xl border border-emerald-300/20 " +
                          (mark === status
                            ? status === "Absent"
                              ? "bg-rose-200 text-black"
                              : "bg-emerald-200 text-black"
                            : "text-emerald-100")
                        }
                        onClick={() =>
                          save(setDoc(ref, { ...m, mark: status }))
                        }
                      >
                        {status}
                      </button>
                    ))}
                  </div>
                  {mark === "Absent" && (
                    <button
                      className="mt-2 text-emerald-200"
                      onClick={() => lecture(m.subject, m.date, true)}
                    >
                      Create catch-up checklist
                    </button>
                  )}
                  {mark && (
                    <button
                      className="text-xs text-emerald-200 underline"
                      onClick={() => save(deleteDoc(ref))}
                    >
                      Clear mark
                    </button>
                  )}
                </fieldset>
              );
            })}
        </article>
        <article className="glass-card">
          <h2 className="font-bold">Attendance history</h2>
          {!history.length && (
            <p className="muted">Your marks will appear here.</p>
          )}
          <div className="max-h-80 overflow-y-auto">
            {history.map(([id, m]) => (
              <button
                key={id}
                className="flex w-full items-center justify-between gap-2 border-b border-emerald-300/10 py-2 text-left"
                onClick={() => {
                  setDate(m.date);
                  window.scrollTo(0, 0);
                }}
              >
                <span>
                  {courseName(m.subject)}
                  <br />
                  <span className="muted">
                    {m.date} · {clockLabel(m.start)}
                  </span>
                </span>
                <span className="text-emerald-200">{m.mark}</span>
              </button>
            ))}
          </div>
        </article>
      </div>
      <article className="glass-card">
        <h2 className="text-lg font-bold">Attendance by course</h2>
        <p className="muted">
          Cancelled and unmarked meetings are excluded. Set late and excused
          rules per course.
        </p>
        {Array.from(courses).map(([id, subject]) => {
          const list = history.filter(([, m]) => courseId(m.subject) === id);
          const [present, late, missed, excused] = statuses.map(
            (status) => list.filter(([, m]) => m.mark === status).length,
          );
          const rule = limits.rows?.[id];
          const penalty = rule?.late ? Math.floor(late / rule.late) : 0;
          const absent = missed + penalty + (rule?.excused ? excused : 0);
          const count = present + late - penalty + absent;
          const limit = limits.rows?.[id]?.limit;
          return (
            <div className="well" key={id}>
              <div className="flex items-start justify-between gap-2">
                <strong>{courseName(subject)}</strong>
                <b className="text-emerald-200">
                  {count
                    ? Number(
                        (((present + late - penalty) * 100) / count).toFixed(1),
                      ) + "%"
                    : "—"}
                </b>
              </div>
              <p className="muted mt-2">
                {present} present · {late} late · {missed} absent · {excused}{" "}
                excused · {penalty} late penalties · {absent} counted absences
              </p>
              {limit !== undefined && (
                <p
                  className={
                    absent >= limit - 1 ? "mt-2 text-amber-200" : "mt-2"
                  }
                  role="status"
                >
                  {absent > limit
                    ? "Absence limit exceeded"
                    : absent === limit
                      ? "Absence limit reached"
                      : limit - absent + " absences remaining"}{" "}
                  · Limit {limit}
                </p>
              )}
              <details>
                <summary>
                  {limit === undefined
                    ? "Set absence limit"
                    : "Edit absence limit"}
                </summary>
                <form
                  key={limit}
                  className="flex items-end gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const form = new FormData(e.currentTarget);
                    const n = String(
                      new FormData(e.currentTarget).get("limit"),
                    );
                    const ref = doc(ownerCollection("attendanceLimits"), id);
                    save(
                      n === ""
                        ? deleteDoc(ref)
                        : setDoc(ref, {
                            limit: Number(n),
                            late: Number(form.get("late")),
                            excused: form.has("excused"),
                          }),
                    );
                    e.currentTarget.closest("details")!.open = false;
                  }}
                >
                  <label>
                    Late marks per absence (0 ignores)
                    <input
                      name="late"
                      type="number"
                      defaultValue={rule?.late || 0}
                      min={0}
                    />
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      name="excused"
                      defaultChecked={rule?.excused}
                    />
                    Count excused absences
                  </label>
                  <label className="flex-1">
                    Allowed absences (blank to clear)
                    <input
                      name="limit"
                      type="number"
                      inputMode="numeric"
                      min="0"
                      max="999"
                      defaultValue={limit}
                    />
                  </label>
                  <button className="save">Save</button>
                </form>
              </details>
            </div>
          );
        })}
      </article>
    </section>
  );
}
