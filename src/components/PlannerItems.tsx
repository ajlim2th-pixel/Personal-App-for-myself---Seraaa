"use client";

import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { Submission } from "./Campus";
import { useRecords } from "@/hooks/useRecords";
import { courseName } from "@/lib/courses";
import { SectionIcon, type View } from "@/components/FloatingNav";
import { clockLabel, schoolDate } from "@/data/schedule";
import {
  errorText,
  removeItem,
  saveItem,
  setOutputStatus,
  type ItemKind,
  type PlannerItem,
  type Status,
} from "@/hooks/usePlanner";

export const field =
  "mt-1 block min-h-10 w-full min-w-0 rounded-lg border border-emerald-300/25 " +
  "bg-[#04120d] px-3 py-2 text-sm text-emerald-50";

export const button =
  "min-h-10 rounded-lg border border-emerald-300/30 bg-emerald-300/10 px-3 py-2 " +
  "text-sm font-medium text-emerald-50 hover:bg-emerald-300/20 disabled:opacity-50";

export const primary =
  "min-h-10 rounded-lg bg-[#89f7be] px-4 py-2 text-sm font-semibold " +
  "text-[#072519] hover:bg-emerald-200 disabled:opacity-50";

export function PlannerPanel({
  view,
  title,
  compact,
  width,
  children,
}: {
  view: View;
  title: string;
  compact: boolean;
  width: string;
  children: ReactNode;
}) {
  return (
    <article
      className={`glass-card pointer-events-auto ${compact ? width : "col-span-full"}`}
    >
      <div className="card-head">
        <span className="card-icon">
          <SectionIcon view={view} size={21} />
        </span>
        <h2 className="text-lg font-semibold">{title}</h2>

        {compact && (
          <a
            className="card-open"
            href={`#${view.toLowerCase()}`}
            aria-label={`Open ${view}`}
          >
            ↗
          </a>
        )}
      </div>
      {children}
    </article>
  );
}

export function ItemForm({
  kind,
  original,
  date = schoolDate(),
  onClose,
}: {
  kind: ItemKind;
  original?: PlannerItem;
  date?: string;
  onClose?: () => void;
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const courses = useRecords<{ slots?: Record<string, { subject: string }> }>(
    "schedule",
  );
  const roster = Object.values(courses.rows?.weekly?.slots || {}).map(
    (x) => x.subject,
  );
  const isOutput = kind === "output";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current) return;

    const form = event.currentTarget;
    const data = new FormData(form);
    const text = (key: string) => String(data.get(key) ?? "");

    lock.current = true;
    setBusy(true);
    setError("");

    try {
      await saveItem(
        kind,
        {
          title: text("title"),
          subject: isOutput ? text("subject") : "Personal",
          when: text("when"),
          notes: text("notes"),
        },
        original,
      );

      form.reset();
      onClose?.();
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={submit}
      className="rounded-xl border border-emerald-300/15 p-3"
    >
      <fieldset disabled={busy} className="grid min-w-0 gap-3 sm:grid-cols-2">
        <legend className="mb-2 text-sm font-semibold">
          {original ? "Edit" : "Add"} {kind}
        </legend>

        <label className="text-sm">
          Title
          <input
            className={field}
            name="title"
            required
            maxLength={120}
            defaultValue={original?.title}
          />
        </label>

        {isOutput && (
          <label className="text-sm">
            Subject
            <select
              className={field}
              name="subject"
              defaultValue={original?.subject ?? "Personal"}
            >
              {Array.from(
                new Set([original?.subject || "Personal", ...roster]),
              ).map((subject) => (
                <option key={subject} value={subject}>
                  {courseName(subject)}
                </option>
              ))}
            </select>
          </label>
        )}

        <label className="text-sm">
          {isOutput ? "Due date & time" : "Date & time"} (Manila)
          <input
            className={field}
            name="when"
            type="datetime-local"
            required
            step={60}
            defaultValue={
              original?.when ?? `${date}T${isOutput ? "23:59" : "09:00"}`
            }
          />
        </label>

        <label className="text-sm">
          Notes
          <textarea
            className={field}
            name="notes"
            rows={1}
            maxLength={1500}
            defaultValue={original?.notes}
          />
        </label>

        <div className="flex flex-wrap gap-2 sm:col-span-2">
          <button className={primary} type="submit">
            {busy ? "Saving…" : original ? "Save changes" : `Add ${kind}`}
          </button>
          {onClose && (
            <button type="button" className={button} onClick={onClose}>
              Cancel
            </button>
          )}
        </div>
      </fieldset>

      {error && (
        <p role="alert" className="mt-2 text-sm text-amber-200">
          {error}
        </p>
      )}
    </form>
  );
}

export function ItemCard({ item }: { item: PlannerItem }) {
  const [editing, setEditing] = useState<PlannerItem | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const [date, time] = item.when.split("T");

  async function action(work: () => Promise<void>) {
    if (lock.current) return;

    lock.current = true;
    setBusy(true);
    setError("");

    try {
      await work();
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  if (editing) {
    return (
      <ItemForm
        kind={item.kind}
        original={editing}
        onClose={() => setEditing(null)}
      />
    );
  }

  return (
    <article className="min-w-0 rounded-xl border border-emerald-300/15 bg-black/15 p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="break-words font-semibold">{item.title}</h4>
        <span className="text-xs text-emerald-200">
          {item.kind === "output" ? item.subject : "Activity"}
        </span>
      </div>

      <time
        dateTime={`${item.when}:00+08:00`}
        className="text-sm text-emerald-100/75"
      >
        {date} · {clockLabel(time)} Manila
      </time>

      {item.kind === "output" && <Submission item={item} />}
      {item.notes
        .split("\n")
        .filter((line) => /^#notes\/[\w-]+$/.test(line))
        .map((line, i) => (
          <a key={i} className="block text-emerald-300 underline" href={line}>
            Open source note {i + 1}
          </a>
        ))}
      {item.notes && (
        <p className="mt-2 whitespace-pre-wrap break-words text-sm">
          {item.notes}
        </p>
      )}

      {item.kind === "output" && (
        <div
          role="group"
          aria-label={`Status of ${item.title}`}
          className="mt-3 flex flex-wrap gap-1"
        >
          {(["Done", "Ongoing", ""] as Status[]).map((status) => (
            <button
              key={status}
              type="button"
              disabled={busy}
              aria-pressed={item.status === status}
              aria-label={status || "Clear status"}
              onClick={() =>
                void action(() => setOutputStatus(item.id, status))
              }
              className={`${button} aria-pressed:bg-emerald-200 aria-pressed:text-emerald-950`}
            >
              {status || "—"}
            </button>
          ))}
        </div>
      )}

      <div className="mt-2 flex gap-4 text-sm text-emerald-200">
        <button type="button" disabled={busy} onClick={() => setEditing(item)}>
          Edit
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            if (window.confirm(`Delete "${item.title}" from your planner?`)) {
              void action(() => removeItem(item));
            }
          }}
        >
          Delete
        </button>
      </div>

      {error && (
        <p role="alert" className="mt-2 text-sm text-amber-200">
          {error}
        </p>
      )}
    </article>
  );
}
