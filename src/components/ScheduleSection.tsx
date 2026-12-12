"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  clockLabel, schoolDate, schoolInstant, weekdays, type ClassSlot,
} from "@/data/schedule";
import { errorText, removeSlot, saveSlot, type Planner } from "@/hooks/usePlanner";
import { button, field, PlannerPanel, primary } from "@/components/PlannerItems";

const weekOrder = [1, 2, 3, 4, 5, 6, 0];
const dayMs = 86_400_000;

function countdown(ms: number) {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (days) return `${days}d ${hours}h ${minutes}m`;
  return `${hours ? `${hours}h ` : ""}${minutes}m ${seconds % 60}s`;
}

function nextOccurrence(slots: ClassSlot[], now: number) {
  const midnight = schoolInstant(schoolDate(now));
  const weekday = new Date(`${schoolDate(now)}T00:00:00Z`).getUTCDay();

  for (let offset = 0; offset <= 7; offset++) {
    const day = (weekday + offset) % 7;
    const date = schoolDate(midnight + offset * dayMs);
    for (const slot of slots) {
      if (slot.day !== day) continue;
      const start = schoolInstant(date, slot.start);
      const end = schoolInstant(date, slot.end);
      if (end > now) return { slot, date, active: start <= now, start, end };
    }
  }
  return null;
}

function ClassForm({ initial, onClose }: { initial: ClassSlot; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current) return;
    const data = new FormData(event.currentTarget);
    const value = (key: string) => String(data.get(key) ?? "");
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await saveSlot({
        id: initial.id,
        day: Number(value("day")),
        subject: value("subject"),
        section: value("section"),
        start: value("start"),
        end: value("end"),
      });
      onClose();
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="rounded-xl border border-emerald-300/25 p-4">
      <fieldset disabled={busy} className="grid gap-3 sm:grid-cols-2">
        <legend className="mb-2 font-semibold">{initial.subject ? "Edit class" : "Add class"}</legend>
        <label className="text-sm">Day
          <select className={field} name="day" defaultValue={initial.day}>
            {weekOrder.map((day) => <option key={day} value={day}>{weekdays[day]}</option>)}
          </select>
        </label>
        <label className="text-sm">Subject
          <input className={field} name="subject" required maxLength={80} defaultValue={initial.subject} />
        </label>
        <label className="text-sm">Section (optional)
          <input className={field} name="section" maxLength={50} defaultValue={initial.section} />
        </label>
        <label className="text-sm">Start
          <input className={field} name="start" type="time" required defaultValue={initial.start} />
        </label>
        <label className="text-sm">End
          <input className={field} name="end" type="time" required defaultValue={initial.end} />
        </label>
        <div className="flex items-end gap-2">
          <button className={primary}>{busy ? "Saving…" : "Save class"}</button>
          <button className={button} type="button" onClick={onClose}>Cancel</button>
        </div>
      </fieldset>
      {error && <p role="alert" className="mt-2 text-amber-200">{error}</p>}
    </form>
  );
}

export default function ScheduleSection({
  planner, compact = false,
}: { planner: Planner; compact?: boolean }) {
  const [now, setNow] = useState(() => Date.now());
  const [editing, setEditing] = useState<ClassSlot | null>(null);
  const [error, setError] = useState("");
  const { slots } = planner.week;

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const today = schoolDate(now);
  const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();
  const next = slots && nextOccurrence(slots, now);
  const days = compact ? [weekday] : weekOrder;

  return (
    <PlannerPanel view="Schedule" title={compact ? "Today's Schedule" : "Weekly schedule"}
      compact={compact} width="col-span-5">
      {(error || planner.week.error) &&
        <p role="alert" className="text-amber-200">{error || planner.week.error}</p>}
      {!slots && !planner.week.error &&
        <p className="text-sm text-emerald-100/70">Loading your week… First setup needs a connection.</p>}

      {next && (
        <div className="rounded-xl border-l-2 border-emerald-300 bg-emerald-300/10 p-3">
          <p className="metric-label">{next.active ? "In class" : "Up next"}</p>
          <p className="mt-1 font-semibold">{next.slot.subject} · {weekdays[next.slot.day]}</p>
          <p className="text-sm tabular-nums">
            {next.active ? "Ends" : "Starts"} in {countdown((next.active ? next.end : next.start) - now)}
          </p>
        </div>
      )}

      {slots && days.map((day) => {
        const classes = slots.filter((slot) => slot.day === day);
        return (
          <section key={day}>
            <h3 className="mb-2 font-semibold text-emerald-100">{weekdays[day]}</h3>
            {!classes.length && (
              <p className="text-sm text-emerald-100/70">{day === 6 ? "Free / Study Day" : "No classes scheduled."}</p>
            )}
            <ul className="grid gap-2">
              {classes.map((slot) => (
                <li key={slot.id}
                  className={`rounded-lg border p-3 ${next?.slot.id === slot.id && (!compact || next.date === today)
                    ? "border-emerald-300/60 bg-emerald-300/10" : "border-emerald-300/15"}`}>
                  <p className="font-medium">{slot.subject}{slot.section && ` · ${slot.section}`}</p>
                  <p className="text-sm text-emerald-100/75">{clockLabel(slot.start)} – {clockLabel(slot.end)}</p>
                  {!compact && (
                    <div className="mt-1 flex gap-4 text-sm text-emerald-200">
                      <button type="button" onClick={() => setEditing(slot)}>Edit</button>
                      <button type="button" onClick={async () => {
                        if (!window.confirm(`Remove ${slot.subject} from ${weekdays[day]}?`)) return;
                        try {
                          await removeSlot(slot.id);
                          setError("");
                        } catch (cause) {
                          setError(errorText(cause));
                        }
                      }}>Remove</button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </section>
        );
      })}

      {compact ? <a href="#schedule" className="text-sm text-emerald-200 underline">View full week</a> :
        editing ? <ClassForm key={editing.id} initial={editing} onClose={() => setEditing(null)} /> :
        <button type="button" className={button} disabled={!slots} onClick={() => setEditing({
          id: crypto.randomUUID(), day: weekday, subject: "", section: "", start: "08:00", end: "09:00",
        })}>Add class</button>}
    </PlannerPanel>
  );
}