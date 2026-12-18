"use client";

import { useKitty } from "./KittyTheme";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  collection,
  deleteField,
  doc,
  limit,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
} from "firebase/firestore";
import type { Planner } from "@/hooks/usePlanner";
import { getOwnerFirestore, getWorkspaceUid } from "@/lib/firebase";

import { courseId, courseName } from "@/lib/courses";

import {
  categories,
  type Policy,
  types,
  standing,
  simulate,
  type Score,
} from "@/lib/grading";

export type Book = {
  policy?: Policy;
  subject: string;
  name?: string;
  goal?: number;
  scores?: Record<string, Score>;
};
type Course = {
  policy?: Policy;
  id: string;
  name: string;
  subject: string;
  goal: number;
  grade: ReturnType<typeof standing>;
  rows: Score[];
  archived: boolean;
};

function coursesFor(subjects: string[], books: Map<string, Book>): Course[] {
  const roster = new Map(subjects.map((s) => [courseId(s), s]));
  const ids = new Set([...roster.keys(), ...books.keys()]);
  return Array.from(ids, (id) => {
    const book = books.get(id);
    const subject = roster.get(id) ?? book!.subject;
    const name = book?.name || courseName(subject);
    const rows = Object.values(book?.scores ?? {}).sort(
      (a, b) =>
        b.date.localeCompare(a.date) ||
        b.created - a.created ||
        b.id.localeCompare(a.id),
    );
    return {
      id,
      subject,
      name,
      goal: book?.goal ?? 80,
      policy: book?.policy,
      grade: standing(rows, book?.policy),
      rows,
      archived: !roster.has(id),
    };
  });
}

function percent(s: Score) {
  return (s.earned / s.possible) * 100;
}

function fmt(n: number) {
  return Number(n.toFixed(1)).toString();
}

function booksRef() {
  return collection(
    getOwnerFirestore(),
    "users",
    getWorkspaceUid(),
    "gradebooks",
  );
}

const input =
  "mt-1 block min-h-11 w-full min-w-0 rounded-xl border border-emerald-300/20 bg-[#04130e] px-3 text-base text-white";
const action =
  "min-h-11 rounded-xl border border-emerald-300/20 px-3 text-sm font-semibold text-emerald-100 hover:bg-emerald-300/10";
const primary =
  "min-h-11 rounded-xl bg-[#89f7be] px-4 font-bold text-[#042418] hover:bg-emerald-200 disabled:opacity-50";

export default function GradesSection({ planner }: { planner: Planner }) {
  const kitty = useKitty();
  const [books, setBooks] = useState<Map<string, Book> | null>(null);
  const [error, setError] = useState("");
  const [sync, setSync] = useState("");
  const [selected, select] = useState("");
  function openCourse(id: string) {
    select(id);
    window.scrollTo(0, 0);
  }
  const { slots, error: weekError } = planner.week;

  useEffect(() => {
    let stop: (() => void) | undefined;
    try {
      stop = onSnapshot(
        query(booksRef(), limit(101)),
        { includeMetadataChanges: true },
        (snap) => {
          if (snap.size > 100) {
            setError(
              "More than 100 course records found. Increase the course limit before continuing.",
            );
            return;
          }
          setBooks(new Map(snap.docs.map((d) => [d.id, d.data() as Book])));
          setSync(
            snap.metadata.hasPendingWrites
              ? "Sync pending"
              : snap.metadata.fromCache
                ? "Cached data"
                : "Synced",
          );
          setError("");
        },
        (e) => setError(e.message),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load grades.");
    }
    return () => stop?.();
  }, []);

  if (error || weekError)
    return (
      <p role="alert" className="col-span-full text-amber-200">
        {error || weekError}
      </p>
    );
  if (!books || !slots)
    return (
      <p role="status" className="col-span-full">
        Loading courses…
      </p>
    );

  const courses = coursesFor(
    slots.map((s) => s.subject),
    books,
  );
  const current = courses.find((c) => c.id === selected);
  const active = courses.filter((c) => !c.archived);
  const scored = active.filter((c) => c.rows.length);
  const graded = kitty ? scored.filter((c) => c.grade.coverage > 0) : [];
  const met = scored.filter((c) => c.grade.value >= c.goal).length;

  return (
    <section
      data-grades
      className="pointer-events-auto col-span-full min-w-0 space-y-4 [color-scheme:dark]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-emerald-100/75">
        {current ? (
          <button className={action} onClick={() => openCourse("")}>
            All courses
          </button>
        ) : (
          <p className="metric-label">Academic performance</p>
        )}
        <span role="status">{sync}</span>
      </div>
      {current ? (
        <CourseDetail key={current.id} course={current} today={planner.today} />
      ) : (
        <>
          {kitty && (
            <div className="kitty-grade">
              <p className="metric-label">Estimated course average</p>
              <strong>
                {graded.length
                  ? fmt(
                      graded.reduce((sum, c) => sum + c.grade.value, 0) /
                        graded.length,
                    ) + "%"
                  : "—"}
              </strong>
              <p className="text-sm">
                Equal weight across courses with applicable scores
              </p>
            </div>
          )}
          <div className="grid grid-cols-3 gap-2 sm:gap-4">
            {[
              ["Courses", active.length],
              ["With scores", scored.length],
              ["On target", met + " / " + scored.length],
            ].map(([label, count]) => (
              <div
                key={label}
                className="rounded-2xl border border-emerald-400/20 bg-[#091914]/85 p-3 backdrop-blur-md sm:p-5"
              >
                <p className="text-xs text-emerald-100/70">{label}</p>
                <p className="mt-2 text-2xl font-bold text-emerald-200 sm:text-3xl">
                  {count}
                </p>
              </div>
            ))}
          </div>
          <p className="text-sm text-emerald-100/70">
            Default weights use exams (30%), performance tasks (30%), quizzes
            (30%) and participation (10%). Only categories with scores count
            toward your target.
          </p>
          {!courses.length && (
            <p>Add a class to your schedule to get started.</p>
          )}
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {courses.map((c) => {
              const latest = c.rows[0];
              const { value, coverage } = c.grade;
              const hit = value >= c.goal;
              return (
                <button
                  key={c.id}
                  onClick={() => openCourse(c.id)}
                  className="glass-card text-left transition-colors hover:border-emerald-300/60"
                  style={{ padding: "1rem", gap: "0.7rem" }}
                >
                  <span className="flex w-full items-center justify-between gap-2 text-xs text-emerald-200/70">
                    {c.archived
                      ? "Outside current schedule"
                      : c.rows.length === 1
                        ? "1 score"
                        : c.rows.length + " scores"}
                    <span className="rounded-full bg-emerald-300/5 px-2 py-1">
                      Goal {c.goal}%
                    </span>
                  </span>
                  <strong className="text-base leading-snug [overflow-wrap:anywhere]">
                    {c.name}
                  </strong>
                  {latest ? (
                    <span className="mt-auto block w-full space-y-2">
                      <span className="flex items-baseline justify-between gap-2">
                        <b className="text-2xl tabular-nums">{fmt(value)}%</b>
                        <span
                          data-target={hit}
                          className={
                            hit
                              ? "text-sm text-emerald-300"
                              : "text-sm text-amber-200"
                          }
                        >
                          {hit ? "On target" : "Below target"}
                        </span>
                      </span>
                      <span className="relative block h-1.5 overflow-hidden rounded-full bg-white/10">
                        <span
                          className={
                            hit
                              ? "block h-full bg-emerald-300"
                              : "block h-full bg-amber-300"
                          }
                          style={{ width: value + "%" }}
                        />
                        <span
                          className="absolute inset-y-0 w-px bg-white/80"
                          style={{ left: c.goal + "%" }}
                        />
                      </span>
                      <span className="block truncate text-xs text-emerald-100/70">
                        Weighted estimate · {coverage}% of weights recorded
                      </span>
                    </span>
                  ) : (
                    <span className="mt-auto text-sm text-emerald-300">
                      Record first score
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}

function CourseDetail({ course: c, today }: { course: Course; today: string }) {
  const [editing, edit] = useState<Score | null>(null);
  const [filter, setFilter] = useState("All");
  const [message, notify] = useState("");
  const [error, fail] = useState("");
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const rows = c.rows.filter((s) => filter === "All" || s.kind === filter);
  const latest = rows[0];
  const prior = latest && rows.slice(1).find((s) => s.kind === latest.kind);
  const delta = prior ? percent(latest) - percent(prior) : 0;
  const hits = rows.filter((s) => percent(s) >= c.goal).length;
  const ref = () => doc(booksRef(), c.id);

  async function write(
    task: () => Promise<void>,
    success: string,
    reset = false,
  ) {
    if (busy) return;
    setBusy(true);
    fail("");
    notify("Saving… If offline, reconnect to finish syncing.");
    try {
      await task();
      if (reset) {
        edit(null);
        form.current?.reset();
      }
      notify(success);
    } catch (e) {
      notify("");
      fail(e instanceof Error ? e.message : "Could not save. Try again.");
    } finally {
      setBusy(false);
    }
  }

  function saveScore(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const title = String(data.get("title")).trim();
    const earned = Number(data.get("earned"));
    const possible = Number(data.get("possible"));
    const date = String(data.get("date"));
    if (
      !title ||
      !Number.isFinite(earned) ||
      !Number.isFinite(possible) ||
      possible <= 0 ||
      earned < 0 ||
      earned > possible ||
      !date ||
      date > today
    ) {
      notify("");
      fail(
        "Enter a title, a valid date and a score between zero and the total points.",
      );
      return;
    }
    const id = editing?.id ?? doc(booksRef()).id;
    const score: Score = {
      id,
      title,
      date,
      earned,
      possible,
      kind: String(data.get("kind")),
      created: editing?.created ?? Date.now(),
    };
    setFilter("All");
    void write(
      () =>
        setDoc(
          ref(),
          { subject: c.subject, scores: { [id]: score } },
          { merge: true },
        ),
      editing ? "Score updated." : "Score saved.",
      true,
    );
  }

  function saveSettings(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const name = String(data.get("name")).trim();
    const goal = Number(data.get("goal"));
    if (!name || goal < 1 || goal > 100 || !Number.isFinite(goal)) {
      notify("");
      fail("Enter a course name and a target between 1 and 100.");
      return;
    }
    void write(
      () => setDoc(ref(), { subject: c.subject, name, goal }, { merge: true }),
      "Course updated.",
    );
  }

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <article className="glass-card">
        <div>
          <h2 className="text-xl font-bold [overflow-wrap:anywhere]">
            {c.name}
          </h2>
          <p className="mt-1 text-sm text-emerald-200/75">
            Personal target · {c.goal}%
          </p>
        </div>
        <section className="space-y-3 rounded-xl bg-emerald-300/5 p-4">
          <GradePolicy key={c.id} c={c} />
          <h3 className="text-sm font-semibold">
            Estimated standing · {c.policy?.period || "All scores"}
          </h3>
          {c.policy?.official && <p>Official mark · {c.policy.official}</p>}
          <p className="text-3xl font-bold tabular-nums">
            {c.grade.coverage ? fmt(c.grade.value) + "%" : "—"}
          </p>
          {c.grade.breakdown.map(({ label, weight, rate }) => (
            <div key={label} className="text-sm">
              <div className="flex justify-between gap-3">
                <span>
                  {label} · {weight}%
                </span>
                <strong>{rate === null ? "—" : fmt(rate * 100) + "%"}</strong>
              </div>
              <div className="mt-1 h-1 rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-emerald-300"
                  style={{ width: (rate ?? 0) * 100 + "%" }}
                />
              </div>
            </div>
          ))}
          <p className="text-xs text-emerald-100/70">
            {c.grade.coverage}% of weights recorded. Each category uses total
            points earned divided by total possible points. Empty categories are
            excluded.
          </p>
        </section>
        <Simulator course={c} />
        {c.rows.length > 1 && <Trend rows={c.rows} policy={c.policy} />}
        <details>
          <summary className="cursor-pointer text-sm text-emerald-300">
            Change full name or target
          </summary>
          <form
            key={c.name + "/" + c.goal}
            onSubmit={saveSettings}
            className="mt-3 grid gap-3 text-sm"
          >
            <label>
              Full course name
              <input
                className={input}
                name="name"
                defaultValue={c.name}
                required
                maxLength={120}
              />
            </label>
            <label>
              Personal target (%)
              <input
                className={input}
                name="goal"
                type="number"
                min="1"
                max="100"
                required
                defaultValue={c.goal}
              />
            </label>
            <button disabled={busy} className={action}>
              Save settings
            </button>
          </form>
        </details>
        <form
          ref={form}
          key={editing?.id ?? "new"}
          onSubmit={saveScore}
          className="grid min-w-0 gap-3 border-t border-emerald-300/15 pt-4 text-sm"
        >
          <h3 className="font-bold">
            {editing ? "Edit score" : "Record a score"}
          </h3>
          <label>
            Assessment type
            <select
              name="kind"
              className={input}
              defaultValue={editing?.kind ?? "Quiz"}
            >
              {categories.map(({ label, weight, kinds }) => (
                <optgroup key={label} label={label + " · " + weight + "%"}>
                  {kinds.map((kind) => (
                    <option key={kind}>{kind}</option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          <label>
            Title
            <input
              className={input}
              name="title"
              required
              maxLength={100}
              defaultValue={editing?.title}
              placeholder="Quiz 1 · Loops"
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label>
              Score
              <input
                className={input}
                name="earned"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                required
                defaultValue={editing?.earned}
              />
            </label>
            <label>
              Out of
              <input
                className={input}
                name="possible"
                type="number"
                inputMode="decimal"
                min="0.01"
                step="0.01"
                required
                defaultValue={editing?.possible}
              />
            </label>
          </div>
          <label>
            Date
            <input
              className={input}
              name="date"
              type="date"
              max={today}
              required
              defaultValue={editing?.date ?? today}
            />
          </label>
          <button className={primary} disabled={busy}>
            {editing ? "Save changes" : "Save score"}
          </button>
          {editing && (
            <button
              className={action}
              type="button"
              disabled={busy}
              onClick={() => edit(null)}
            >
              Cancel edit
            </button>
          )}
        </form>
        {message && (
          <p role="status" className="text-sm text-emerald-200">
            {message}
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm text-amber-200">
            {error}
          </p>
        )}
      </article>

      <article className="glass-card">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-bold">Score history</h3>
          <select
            aria-label="Filter assessment type"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="min-h-11 rounded-xl border border-emerald-300/20 bg-[#04130e] px-3"
          >
            {["All", ...types].map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </div>
        {!latest ? (
          <p>No scores for this selection yet.</p>
        ) : (
          <>
            <div className="space-y-2 rounded-xl bg-emerald-300/5 p-4">
              <p className="text-sm text-emerald-100/75">
                Latest {latest.kind.toLowerCase()} · {latest.date}
              </p>
              <p className="text-3xl font-bold">{fmt(percent(latest))}%</p>
              <p>
                {hits} of {rows.length} at or above your {c.goal}% target
              </p>
              {prior && (
                <p className="text-sm text-emerald-100/80">
                  {delta > 0 ? "+" : ""}
                  {fmt(delta)} percentage points vs. previous{" "}
                  {latest.kind.toLowerCase()}
                </p>
              )}
              <p className="text-xs text-emerald-100/60">
                Filtering history does not change your standing.
              </p>
            </div>
            <ul className="divide-y divide-emerald-300/15">
              {rows.map((s) => (
                <li key={s.id} className="py-3">
                  <p className="text-xs text-emerald-100/70">
                    {s.kind} · {s.date}
                  </p>
                  <p className="my-1 font-semibold [overflow-wrap:anywhere]">
                    {s.title}
                  </p>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={
                        percent(s) >= c.goal
                          ? "text-emerald-300"
                          : "text-amber-200"
                      }
                    >
                      {s.earned} / {s.possible} · {fmt(percent(s))}%
                    </span>
                    <div className="flex gap-2">
                      <button
                        className={action}
                        disabled={busy}
                        onClick={() => {
                          edit(s);
                          notify("");
                          fail("");
                          requestAnimationFrame(() =>
                            form.current?.scrollIntoView({ block: "center" }),
                          );
                        }}
                      >
                        Edit
                      </button>
                      <button
                        className={action + " text-rose-200"}
                        disabled={busy}
                        onClick={() => {
                          if (
                            window.confirm(
                              "Delete " + s.title + " from " + c.name + "?",
                            )
                          ) {
                            void write(
                              () =>
                                updateDoc(ref(), {
                                  ["scores." + s.id]: deleteField(),
                                }),
                              "Score deleted.",
                              editing?.id === s.id,
                            );
                          }
                        }}
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </article>
    </div>
  );
}

function Simulator({ course }: { course: Course }) {
  const [kind, setKind] = useState("Exam");
  const [out, setOut] = useState("100");
  const [score, setScore] = useState("90");
  const total = Number(out),
    earned = Number(score);
  const valid =
    total > 0 &&
    total <= 1000000 &&
    earned >= 0 &&
    earned <= total &&
    score !== "" &&
    [out, score].every((v) => /^\d+(?:\.\d{1,2})?$/.test(v));
  const result = valid
    ? simulate(course.rows, course.goal, kind, total, earned, course.policy)
    : null;
  return (
    <details className="phase-panel well">
      <summary>Grade simulator</summary>
      <div className="grid gap-3">
        <p className="muted">
          Try one additional assessment. Your saved scores stay unchanged.
        </p>
        <label>
          Assessment
          <select value={kind} onChange={(e) => setKind(e.target.value)}>
            {categories.map((group) => (
              <optgroup
                key={group.label}
                label={group.label + " · " + group.weight + "%"}
              >
                {group.kinds.map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label>
            Trial score
            <input
              type="number"
              inputMode="decimal"
              min="0"
              step=".01"
              max={out}
              value={score}
              onChange={(e) => setScore(e.target.value)}
            />
          </label>
          <label>
            Out of
            <input
              type="number"
              inputMode="decimal"
              min=".01"
              step=".01"
              value={out}
              onChange={(e) => setOut(e.target.value)}
            />
          </label>
        </div>
        <div aria-live="polite">
          {result ? (
            <>
              <p className="metric-label">Projected standing</p>
              <p className="text-2xl font-bold text-emerald-200">
                {Number(result.value.toFixed(2))}%
              </p>
              <p className={result.needed === null ? "text-amber-200" : ""}>
                {result.needed === null
                  ? "Even full marks would bring you to " +
                    Number(result.ceiling.toFixed(2)) +
                    "%. You’ll need more assessments to reach " +
                    course.goal +
                    "%."
                  : "Minimum for " +
                    course.goal +
                    "%: " +
                    result.needed +
                    " / " +
                    total +
                    " points."}
              </p>
            </>
          ) : (
            <p>Enter a valid score and total with up to two decimal places.</p>
          )}
        </div>
      </div>
    </details>
  );
}

function Trend({ rows, policy }: { rows: Score[]; policy?: Policy }) {
  const dates = Array.from(new Set(rows.map((r) => r.date)))
    .slice(0, 6)
    .reverse();
  if (dates.length < 2) return null;
  return (
    <details className="phase-panel well">
      <summary>Standing over time</summary>
      <p className="muted">
        Cumulative weighted estimate on your last six scoring dates.
      </p>
      {dates.map((date) => {
        const value = standing(
          rows.filter((r) => r.date <= date),
          policy,
        ).value;
        return (
          <div
            key={date}
            className="mt-3 flex items-center gap-3 text-xs tabular-nums"
          >
            <span>{date}</span>
            <div className="h-2 flex-1 rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-emerald-300"
                style={{ width: value + "%" }}
              />
            </div>
            <b>{fmt(value)}%</b>
          </div>
        );
      })}
    </details>
  );
}

function GradePolicy({ c }: { c: Course }) {
  const [draft, set] = useState<Policy>(
    c.policy || {
      weights: categories.map((x) => x.weight),
      drop: false,
      average: false,
      official: "",
      period: "",
      from: "",
      until: "",
    },
  );
  const [message, msg] = useState("");
  const valid =
    draft.weights.every((x) => x >= 0 && x <= 100) &&
    Math.abs(draft.weights.reduce((a, b) => a + b) - 100) < 0.00001 &&
    (!draft.from || !draft.until || draft.from <= draft.until);
  const preview = standing(c.rows, draft);
  return (
    <details className="student-card">
      <summary>Course grading rules</summary>
      <label>
        Period
        <input
          value={draft.period}
          placeholder="All scores"
          onChange={(e) => set({ ...draft, period: e.target.value })}
        />
      </label>
      {(["from", "until"] as const).map((k) => (
        <label key={k}>
          {k}
          <input
            type="date"
            value={draft[k]}
            onChange={(e) => set({ ...draft, [k]: e.target.value })}
          />
        </label>
      ))}
      {categories.map((x, i) => (
        <label key={x.label}>
          {x.label} %
          <input
            type="number"
            min={0}
            max={100}
            value={draft.weights[i]}
            onChange={(e) =>
              set({
                ...draft,
                weights: draft.weights.map((v, j) =>
                  i === j ? +e.target.value : v,
                ),
              })
            }
          />
        </label>
      ))}
      <label>
        <input
          type="checkbox"
          checked={draft.drop}
          onChange={(e) => set({ ...draft, drop: e.target.checked })}
        />
        Drop lowest quiz when there are two or more
      </label>
      <br />
      <label>
        <input
          type="checkbox"
          checked={draft.average}
          onChange={(e) => set({ ...draft, average: e.target.checked })}
        />
        Equal scores within each category
      </label>
      <label>
        Official mark
        <input
          value={draft.official}
          onChange={(e) => set({ ...draft, official: e.target.value })}
        />
      </label>
      <p>
        {valid
          ? preview.coverage
            ? "Preview · " + preview.value.toFixed(2) + "%"
            : "No scores in range"
          : "Check dates and total weights (100%)"}
      </p>
      <button
        disabled={!valid}
        onClick={async () => {
          try {
            await setDoc(
              doc(booksRef(), c.id),
              { policy: draft, subject: c.subject },
              { merge: true },
            );
            msg("Rules saved");
          } catch {
            msg("Could not save rules");
          }
        }}
      >
        Apply rules
      </button>
      <p role="status">{message}</p>
    </details>
  );
}
