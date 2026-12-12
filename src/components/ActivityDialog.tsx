"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  activityTypes, errorText, removeItem, saveActivity,
  type ActivityType, type Lead, type PlannerItem,
} from "@/hooks/usePlanner";

export const accents = {
  Important: "#FB7185",
  "Output Deadline": "#FBBF24",
  "School / Lab": "#38BDF8",
  Personal: "#10B981",
  Reminder: "#34D399",
};

export function categoryOf(item: PlannerItem) {
  return item.kind === "output" ? "Output Deadline" : item.category;
}

export const input =
  "block w-full min-w-0 rounded-xl border border-emerald-500/25 bg-[#061510] " +
  "px-3 py-2.5 text-sm text-emerald-50 focus:border-emerald-400";

export const circle =
  "inline-flex size-10 shrink-0 items-center justify-center rounded-full border " +
  "border-emerald-500/25 bg-[#0D231C] text-emerald-100 hover:border-emerald-400/70";

function stepTime(time: string, change: number) {
  const [hour, minute] = (time || "09:00").split(":").map(Number);
  const value = (hour * 60 + minute + change + 1440) % 1440;
  return `${String(Math.floor(value / 60)).padStart(2, "0")}:${String(value % 60).padStart(2, "0")}`;
}

function TimeField({ label, value, onChange }: {
  label: string;
  value: string;
  onChange: (time: string) => void;
}) {
  return (
    <div>
      <label className="grid gap-1 text-sm">
        {label}
        <input type="time" required step={60} className={input}
          value={value} onChange={(event) => onChange(event.target.value)} />
      </label>
      <div className="mt-1 flex justify-between text-sm text-emerald-200">
        <button type="button" aria-label={`${label} minus 15 minutes`}
          onClick={() => onChange(stepTime(value, -15))}>‹ 15m</button>
        <button type="button" aria-label={`${label} plus 15 minutes`}
          onClick={() => onChange(stepTime(value, 15))}>15m ›</button>
      </div>
    </div>
  );
}

export default function ActivityDialog({ date, item, onClose }: {
  date: string;
  item?: PlannerItem;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [category, setCategory] = useState<ActivityType>(item?.category ?? "Personal");
  const [start, setStart] = useState(item?.when.slice(11) ?? "09:00");
  const [end, setEnd] = useState(item?.end || stepTime(start, 60));
  const [lead, setLead] = useState<Lead>(item?.lead ?? 2880);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  async function perform(work: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await work();
      onClose();
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const text = (key: string) => String(data.get(key) ?? "");
    void perform(() => saveActivity({
      title: text("title"),
      subject: item?.subject ?? "Personal",
      when: `${text("date")}T${start}`,
      notes: text("notes"),
      category, end, link: text("link"), lead,
    }, item));
  }

  return (
    <dialog ref={dialog} aria-labelledby="activity-heading"
      onCancel={(event) => { event.preventDefault(); if (!lock.current) onClose(); }}
      className="fixed inset-0 m-auto max-h-[90svh] w-[min(94vw,28rem)] overflow-y-auto rounded-2xl border border-emerald-500/35 bg-[#0A1C16]/95 p-6 text-emerald-50 shadow-[0_20px_60px_rgba(0,0,0,0.75)] backdrop-blur-xl backdrop:bg-black/65">
      <form onSubmit={submit}>
        <fieldset disabled={busy} className="grid min-w-0 gap-4">
          <div className="flex items-center justify-between gap-3">
            <h2 id="activity-heading" className="font-semibold">{item ? "Edit activity" : "New activity"}</h2>
            <button type="button" onClick={onClose} aria-label="Close activity editor" className={circle}>×</button>
          </div>
          <input autoFocus name="title" required maxLength={120} aria-label="Activity title"
            placeholder="Activity Title" defaultValue={item?.title}
            className="min-w-0 border-b border-emerald-400/25 bg-transparent py-2 text-2xl font-semibold" />
          <div className="grid grid-cols-2 gap-3">
            <label className="grid gap-1 text-sm">Date
              <input className={input} name="date" type="date" required
                defaultValue={item?.when.slice(0, 10) ?? date} />
            </label>
            <label className="grid gap-1 text-sm">Type
              <span className="relative">
                <span aria-hidden="true" className="absolute top-1/2 left-2.5 size-2 -translate-y-1/2 rounded-full"
                  style={{ backgroundColor: accents[category] }} />
                <select value={category} className={`${input} pl-6`}
                  onChange={(event) => setCategory(event.target.value as ActivityType)}>
                  {activityTypes.map((type) => <option key={type}>{type}</option>)}
                </select>
              </span>
            </label>
            <TimeField label="Start time" value={start} onChange={setStart} />
            <TimeField label="End time" value={end} onChange={setEnd} />
          </div>
          {end && start && end < start && <p className="text-xs text-emerald-200">Ends the following day.</p>}
          <label className="grid gap-1 text-sm">Note
            <textarea className={input} name="notes" rows={2} maxLength={1500}
              placeholder="Add Note" defaultValue={item?.notes} />
          </label>
          <label className="grid gap-1 text-sm">Link
            <input className={input} type="url" name="link" defaultValue={item?.link}
              placeholder="Add Meet / Docs / Submission link" />
          </label>
          <div role="group" aria-label="Reminder lead time" className="flex flex-wrap gap-2">
            {([[2880, "48h before"], [60, "1h before"], [0, "At time"]] as const).map(([minutes, label]) => (
              <button type="button" key={minutes} aria-pressed={lead === minutes}
                onClick={() => setLead(minutes)}
                className="rounded-full border border-emerald-500/25 px-3 py-1.5 text-xs aria-pressed:bg-emerald-200 aria-pressed:text-emerald-950">
                {label}
              </button>
            ))}
          </div>
          {error && <p role="alert" className="text-sm text-rose-200">{error}</p>}
          <div className="relative flex min-h-11 items-center justify-center">
            {item && <button type="button" className="absolute left-0 text-sm text-rose-300"
              onClick={() => {
                if (window.confirm(`Delete "${item.title}"?`)) void perform(() => removeItem(item));
              }}>Delete</button>}
            <button type="submit"
              className="rounded-xl bg-emerald-500 px-8 py-2.5 font-semibold text-slate-950 shadow-[0_0_20px_rgba(16,185,129,0.4)] hover:bg-emerald-400">
              {busy ? "Saving…" : "Save"}
            </button>
          </div>
        </fieldset>
      </form>
    </dialog>
  );
}