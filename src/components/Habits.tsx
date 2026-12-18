"use client";
import { useState } from "react";
import { deleteDoc, doc, setDoc, updateDoc } from "firebase/firestore";
import { ownerCollection } from "@/lib/firebase";
import { useRecords } from "@/hooks/useRecords";
import { completion, dayShift, streak, type Habit } from "@/lib/study";

const suggestions = [
  "Practice coding",
  "Exercise",
  "Read",
  "Drink water",
  "Review notes",
  "No spending",
];

export default function Habits({ today }: { today: string }) {
  const { rows, sync, error } = useRecords<Habit>("habits");
  const [name, change] = useState("");
  const [date, select] = useState("");
  const [issue, report] = useState("");
  const [editing, edit] = useState("");
  const selected = date || today;
  if (error) return <p role="alert">{error}</p>;
  if (!rows) return <p>Loading habits…</p>;
  const habits = Object.values(rows);
  const daily = completion(habits, selected);
  const days = Array.from({ length: 84 }, (_, i) => dayShift(today, i - 83));
  const history = days.map((d) => completion(habits, d));
  const total = history.reduce((sum, s) => sum + s.total, 0);
  const done = history.reduce((sum, s) => sum + s.done, 0);
  const save = (task: Promise<void>) => {
    report("");
    task.catch((e) => report(e.message));
  };
  return (
    <div className="focus-columns">
      <article className="glass-card">
        <header className="flex items-center justify-between">
          <h2 className="text-lg font-bold">Daily habits</h2>
          <span className="muted">{sync}</span>
        </header>
        <div className="well flex items-center gap-4">
          <div
            className="habit-donut"
            style={{
              background:
                "conic-gradient(var(--habit-fill, #88f7be) " +
                100 * daily.rate +
                "%, var(--habit-base, #214237) 0)",
            }}
          >
            <b>{Math.round(100 * daily.rate)}%</b>
          </div>
          <div>
            <p className="metric-label">
              {selected === today ? "Today" : selected}
            </p>
            <strong className="text-lg">
              {daily.done} of {daily.total} done
            </strong>
          </div>
        </div>
        <div className="flex items-end gap-2">
          <label className="flex-1">
            Check-in date
            <input
              type="date"
              max={today}
              value={selected}
              onChange={(e) => {
                if (e.target.value <= today) select(e.target.value);
              }}
            />
          </label>
          <button className="outline-btn" onClick={() => select("")}>
            Today
          </button>
        </div>
        {issue && (
          <p role="alert" className="text-amber-200">
            {issue}
          </p>
        )}
        {daily.total === 0 && (
          <p className="muted">
            {habits.length
              ? "No habits started by this date."
              : "Add a habit to start tracking your streak."}
          </p>
        )}
        <ul className="divide-y divide-emerald-200/15">
          {Object.entries(rows)
            .filter(([, h]) => h.created <= selected)
            .sort(([, a], [, b]) => a.name.localeCompare(b.name))
            .map(([id, h]) => {
              const ref = doc(ownerCollection("habits"), id);
              const checked = !!h.checks[selected];
              const { current, best } = streak(h, today);
              return (
                <li key={id} className="py-2">
                  <div className="flex items-center gap-2">
                    <button
                      className="flex min-w-0 flex-1 items-center gap-3 text-left"
                      aria-pressed={checked}
                      onClick={() =>
                        save(
                          updateDoc(ref, { ["checks." + selected]: !checked }),
                        )
                      }
                    >
                      <span className="habit-check">{checked ? "✓" : ""}</span>
                      <span>
                        <b>{h.name}</b>
                        <br />
                        <span className="muted habit-streak">
                          {current} day streak · Best {best}
                        </span>
                      </span>
                    </button>
                    <button
                      aria-label={"Edit " + h.name}
                      className="text-emerald-200"
                      onClick={() => edit(editing === id ? "" : id)}
                    >
                      {editing === id ? "Close" : "Edit"}
                    </button>
                  </div>
                  {editing === id && (
                    <form
                      className="mt-3 grid gap-2"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const next = String(
                          new FormData(e.currentTarget).get("name"),
                        ).trim();
                        if (
                          !next ||
                          Object.entries(rows).some(
                            ([k, v]) =>
                              k !== id &&
                              v.name.toLowerCase() === next.toLowerCase(),
                          )
                        ) {
                          report("Enter a unique habit name.");
                          return;
                        }
                        save(updateDoc(ref, { name: next }));
                        edit("");
                      }}
                    >
                      <label>
                        Habit name
                        <input
                          name="name"
                          maxLength={60}
                          required
                          defaultValue={h.name}
                        />
                      </label>
                      <div className="flex justify-between">
                        <button className="save">Save</button>
                        <button
                          type="button"
                          className="text-rose-200"
                          onClick={() => {
                            if (
                              confirm(
                                "Delete " +
                                  h.name +
                                  " and its entire check-in history?",
                              )
                            ) {
                              save(deleteDoc(ref));
                              edit("");
                            }
                          }}
                        >
                          Delete habit
                        </button>
                      </div>
                    </form>
                  )}
                </li>
              );
            })}
        </ul>
        <form
          className="grid gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const title = name.trim();
            if (
              !title ||
              habits.some((h) => h.name.toLowerCase() === title.toLowerCase())
            ) {
              report("Enter a unique habit name.");
              return;
            }
            save(
              setDoc(doc(ownerCollection("habits")), {
                name: title,
                created: today,
                checks: {},
              }),
            );
            change("");
            select("");
          }}
        >
          <label>
            New daily habit
            <input
              placeholder="Practice DSA for 20 minutes"
              maxLength={60}
              required
              value={name}
              onChange={(e) => change(e.target.value)}
            />
          </label>
          <button className="save">Add habit</button>
          {!habits.length && (
            <div className="flex flex-wrap gap-2">
              {suggestions.map((s) => (
                <button
                  type="button"
                  className="outline-btn"
                  key={s}
                  onClick={() => change(s)}
                >
                  {s}
                </button>
              ))}
            </div>
          )}
        </form>
      </article>
      <article className="glass-card">
        <h2 className="text-lg font-bold">Consistency</h2>
        <div>
          <p className="metric-label">Last 12 weeks</p>
          <strong className="text-3xl text-emerald-200">
            {total ? Math.round((100 * done) / total) + "%" : "—"}
          </strong>
          <p className="muted">
            {done} of {total} daily check-ins
          </p>
        </div>
        <div
          className="habit-map"
          role="img"
          aria-label="Daily habit completion, oldest at top left and today at bottom right"
        >
          {history.map((s, i) => (
            <span
              key={days[i]}
              data-selected={selected === days[i]}
              title={days[i] + " · " + s.done + "/" + s.total}
              style={{
                background: s.total
                  ? "rgba(var(--habit-rgb, 103,250,175)," +
                    (0.12 + 0.88 * s.rate) +
                    ")"
                  : "#ffffff0b",
              }}
            />
          ))}
        </div>
        <div className="flex justify-between muted">
          <span>{days[0]}</span>
          <span>Today</span>
        </div>
        <p className="muted">
          Each column covers seven days, top to bottom. Brighter squares mean
          more habits completed. Your streak stays active until you miss an
          entire day in Manila.
        </p>
      </article>
    </div>
  );
}
