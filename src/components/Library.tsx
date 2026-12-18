"use client";
import { KittyAccount } from "./KittyTheme";
import { useContext, useState, lazy, Suspense, type FormEvent } from "react";
import { doc, setDoc, deleteDoc, updateDoc } from "firebase/firestore";
import { isWorkspaceOwner, ownerCollection } from "@/lib/firebase";
import { useRecords } from "@/hooks/useRecords";
import type { Planner } from "@/hooks/usePlanner";
import { courseName } from "@/lib/courses";
import { courseList } from "@/lib/study";
import type { Book } from "./GradesSection";

import WeeklyReport from "./WeeklyReport";
const Preview = lazy(() => import("./NotePreview"));
export type Preferences = {
  aliases?: Record<string, string>;
  muted?: string[];
  hideCard?: boolean;
  ownerKitty?: boolean;
  kittyDark?: boolean;
  kittyCompanion?: boolean;
  theme: string;
  layout: string;
  first: string;
  hidden: boolean;
  motion: string;
  greeting: string;
  units: number;
};
type Kind = "notes" | "projects" | "archive";
export type Entry = {
  title: string;
  body: string;
  subject: string;
  updated: number;
  pinned: boolean;
  link: string;
  repo: string;
  stack: string;
  bugs: string;
  ideas: string;
  minutes: number;
  tasks: { text: string; done: boolean }[];
  year: string;
  term: string;
  units: number;
  grade: string;
  status: string;
  prereq: string;
  file?: { name: string; url: string } | null;
};
const tabs = ["notes", "projects", "archive", "reports", "settings", "search"];
const labels = { notes: "note", projects: "project", archive: "course" };
type Props = {
  page: string;
  planner: Planner;
  settings: ReturnType<typeof useRecords<Preferences>>;
};
function url(value: string) {
  try {
    const u = new URL(value);
    return ["https:", "http:"].includes(u.protocol) ? u.href : "";
  } catch {
    return "";
  }
}
export default function Library({ page, planner, settings }: Props) {
  const [issue, report] = useState("");
  const kitty = useContext(KittyAccount);
  const owner = isWorkspaceOwner();
  const prefs = settings.rows?.dashboard;
  function change(data: Partial<Preferences>) {
    report("");
    void setDoc(doc(ownerCollection("preferences"), "dashboard"), data, {
      merge: true,
    }).catch((e) => report(e.message));
  }
  return (
    <section className="library phase-panel pointer-events-auto col-span-full">
      <nav className="section-switch mb-4" aria-label="More sections">
        {tabs.map((t) => (
          <a
            className="capitalize"
            href={"#" + t}
            key={t}
            aria-current={
              page === t || (page === "last-week" && t === "reports")
                ? "page"
                : undefined
            }
          >
            {t}
          </a>
        ))}
      </nav>
      {(issue || settings.error) && (
        <p role="alert">{issue || settings.error}</p>
      )}
      {page === "reports" || page === "last-week" ? (
        <WeeklyReport
          key={page}
          previous={page === "last-week"}
          planner={planner}
        />
      ) : page === "settings" ? (
        <article className="glass-card">
          <h2>Personalize your dashboard</h2>
          {settings.rows && (
            <div className="grid gap-4 sm:grid-cols-2">
              {owner && (
                <label>
                  Appearance
                  <select
                    value={
                      kitty
                        ? prefs?.kittyDark
                          ? "dark"
                          : "light"
                        : prefs?.theme || "Emerald"
                    }
                    onChange={(event) => {
                      const value = event.target.value;
                      change(
                        value === "light" || value === "dark"
                          ? { ownerKitty: true, kittyDark: value === "dark" }
                          : { ownerKitty: false, theme: value },
                      );
                    }}
                  >
                    <option>Emerald</option>
                    <option>Ocean</option>
                    <option>Lavender</option>
                    <option value="light">Hello Kitty Light</option>
                    <option value="dark">Hello Kitty Dark</option>
                  </select>
                </label>
              )}
              {kitty && (
                <label>
                  Kitty companion
                  <select
                    value={prefs?.kittyCompanion ? "Show" : "Hide"}
                    onChange={(e) =>
                      change({ kittyCompanion: e.target.value === "Show" })
                    }
                  >
                    <option>Hide</option>
                    <option>Show</option>
                  </select>
                </label>
              )}
              {(
                [
                  ["theme", "Accent", ["Emerald", "Ocean", "Lavender"]],
                  [
                    "motion",
                    kitty ? "Floating hearts" : "Space background",
                    ["Auto", "Dim", "Off"],
                  ],
                  [
                    "layout",
                    "Overview card size",
                    ["Original", "Equal", "Full width"],
                  ],
                  [
                    "first",
                    "First card",
                    ["Expenses", "Schedule", "Calendar", "Outputs"],
                  ],
                ] as const
              )
                .filter(([key]) => (!owner && !kitty) || key !== "theme")
                .map(([key, title, opts]) => (
                  <label key={key}>
                    {title}
                    <select
                      value={prefs?.[key] ?? opts[0]}
                      onChange={(e) => change({ [key]: e.target.value })}
                    >
                      {opts.map((o) => (
                        <option key={o} value={o}>
                          {o === "Expenses" ? "Wallet" : o}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              <label>
                Overview balances
                <select
                  value={prefs?.hidden ? "Hidden" : "Visible"}
                  onChange={(e) =>
                    change({ hidden: e.target.value === "Hidden" })
                  }
                >
                  <option>Visible</option>
                  <option>Hidden</option>
                </select>
              </label>
              <form
                key={prefs?.greeting}
                onSubmit={(e) => {
                  e.preventDefault();
                  change({
                    greeting: String(
                      new FormData(e.currentTarget).get("greeting"),
                    ).trim(),
                  });
                }}
              >
                <label>
                  Overview greeting
                  <input
                    name="greeting"
                    maxLength={90}
                    defaultValue={prefs?.greeting}
                  />
                </label>
                <button>Save greeting</button>
              </form>
            </div>
          )}
          <p className="muted">
            {settings.sync} · Ctrl / ⌘ + K opens search. Hidden balances still
            appear in Wallet.
          </p>
        </article>
      ) : page === "search" ? (
        <Search />
      ) : (
        <Collection
          key={page}
          kind={page as Kind}
          planner={planner}
          target={prefs?.units || 0}
          setTarget={(units) => change({ units })}
        />
      )}
    </section>
  );
}
function Search() {
  const [text, type] = useState("");
  return (
    <article className="glass-card">
      <h2>Search your library</h2>
      <input
        id="library-search"
        autoFocus
        aria-label="Search library"
        value={text}
        placeholder="Search notes, projects and courses"
        onChange={(e) => type(e.target.value)}
      />
      <div className="flex flex-wrap gap-2">
        {[
          "Overview",
          "Wallet",
          "Calendar",
          "Schedule",
          "Grades",
          "Attendance",
          "Outputs",
          "Focus",
          "Habits",
          "Study-plan",
          "Reports",
        ]
          .filter((x) => x.toLowerCase().includes(text.toLowerCase()))
          .map((x) => (
            <a className="shortcut" key={x} href={"#" + x.toLowerCase()}>
              {x.replace("-", " ")}
            </a>
          ))}
      </div>
      {(["notes", "projects", "archive"] as const).map((kind) => (
        <Results key={kind} kind={kind} query={text} />
      ))}
    </article>
  );
}
function matches(row: Entry, q: string) {
  const extra = row as Entry & {
    blocks?: { text: string; body?: string }[];
    tags?: string[];
  };
  return [
    row.title,
    row.subject,
    row.body,
    ...(extra.blocks || []).flatMap((x) => [x.text, x.body]),
    ...(extra.tags || []),
    ...(row.tasks || []).map((t) => t.text),
  ]
    .join(" ")
    .toLowerCase()
    .includes(q.trim().toLowerCase());
}
function Results({ kind, query }: { kind: Kind; query: string }) {
  const data = useRecords<Entry>(kind);
  const hits = Object.entries(data.rows ?? {}).filter(([, r]) =>
    matches(r, query),
  );
  return (
    <section>
      <h3 className="capitalize">
        {kind} · {hits.length}
      </h3>
      {data.error}
      {hits.map(([id, r]) => (
        <details key={id}>
          <summary>{r.title}</summary>
          <Content row={r} kind={kind} />
          <a
            href={
              kind === "notes" ? "#notes/" + encodeURIComponent(id) : "#" + kind
            }
          >
            Open {kind}
          </a>
        </details>
      ))}
    </section>
  );
}
function ArchiveSummary({
  rows,
  target,
  setTarget,
}: {
  rows: Entry[];
  target: number;
  setTarget: (n: number) => void;
}) {
  const passed = rows.filter((r) => r.status === "Completed");
  const unique = new Map(passed.map((r) => [r.title.toLowerCase(), r.units]));
  const units = [...unique.values()].reduce((a, b) => a + b, 0);
  const graded = passed.filter((r) => r.grade && Number(r.grade) > 0);
  const weight = graded.reduce((a, b) => a + b.units, 0);
  return (
    <div className="well grid gap-3">
      <h2>Degree progress</h2>
      <strong className="text-2xl text-emerald-200">
        {units} {target ? "/ " + target : ""} units
      </strong>
      {!!target && (
        <>
          <progress value={units} max={target} />
          <p>
            {Math.round((100 * units) / target)}% complete ·{" "}
            {Math.max(0, target - units)} units left
          </p>
        </>
      )}
      <p>
        Unit-weighted average ·{" "}
        {weight
          ? (
              graded.reduce((a, b) => a + b.units * Number(b.grade), 0) / weight
            ).toFixed(2)
          : "—"}
      </p>
      <p className="muted">
        Uses numeric final grades on completed courses only. Enter one grading
        scale throughout. Repeated course names earn units once.
      </p>
      <form
        key={target}
        className="flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setTarget(Number(new FormData(e.currentTarget).get("units")));
        }}
      >
        <label className="flex-1">
          Degree units required
          <input
            name="units"
            type="number"
            min="1"
            max="999"
            required
            defaultValue={target || ""}
          />
        </label>
        <button className="save">Save</button>
      </form>
    </div>
  );
}
function Collection({
  kind,
  planner,
  target,
  setTarget,
}: {
  kind: Kind;
  planner: Planner;
  target: number;
  setTarget: (n: number) => void;
}) {
  const { rows, error, sync } = useRecords<Entry>(kind);
  const [editing, edit] = useState("");
  const [query, filter] = useState("");
  const [group, select] = useState("");
  const [issue, report] = useState("");
  const ref = (id: string) => doc(ownerCollection(kind), id);
  if (error) return <p role="alert">{error}</p>;
  if (!rows) return <p>Loading {kind}…</p>;
  const subjects = [
    ...new Set((planner.week.slots ?? []).map((s) => courseName(s.subject))),
  ];
  const category = (r: Entry) =>
    kind === "archive"
      ? r.year + " · " + r.term
      : kind === "notes"
        ? r.subject
        : r.status;
  const groups = [...new Set(Object.values(rows).map(category))]
    .sort()
    .reverse();
  const list = Object.entries(rows)
    .filter(
      ([, r]) =>
        matches(r, query) && (!groups.includes(group) || category(r) === group),
    )
    .sort(
      ([, a], [, b]) =>
        Number(b.pinned) - Number(a.pinned) || b.updated - a.updated,
    );
  if (editing)
    return (
      <Editor
        kind={kind}
        row={rows[editing]}
        subjects={subjects}
        close={() => edit("")}
        save={async (data) => {
          const id =
            editing === "new" ? doc(ownerCollection(kind)) : ref(editing);
          await setDoc(id, data);
          filter("");
          select("");
          edit("");
        }}
      />
    );
  return (
    <div className="library-grid">
      <article className="glass-card">
        <header className="flex flex-wrap items-center justify-between gap-2">
          <h2>
            {kind === "archive"
              ? "Academic archive"
              : kind === "notes"
                ? "Knowledge vault"
                : "Personal projects"}
          </h2>
          <span className="muted">{sync}</span>
        </header>
        <button className="save" onClick={() => edit("new")}>
          + New {labels[kind]}
        </button>
        <input
          placeholder={"Search " + kind}
          aria-label={"Search " + kind}
          value={query}
          onChange={(e) => filter(e.target.value)}
        />
        <select
          aria-label="Filter records"
          value={groups.includes(group) ? group : ""}
          onChange={(e) => select(e.target.value)}
        >
          <option value="">
            All{" "}
            {kind === "archive"
              ? "terms"
              : kind === "projects"
                ? "statuses"
                : "subjects"}
          </option>
          {groups.map((g) => (
            <option key={g}>{g}</option>
          ))}
        </select>
        {kind === "archive" && (
          <>
            <ArchiveSummary
              rows={Object.values(rows)}
              target={target}
              setTarget={setTarget}
            />
            <Estimates planner={planner} />
          </>
        )}
      </article>
      <div className="grid min-w-0 gap-3">
        {issue && <p role="alert">{issue}</p>}
        {!list.length && (
          <article className="glass-card">
            <h2>
              {Object.keys(rows).length ? "No matches" : "No " + kind + " yet"}
            </h2>
            <p className="muted">
              {kind === "notes"
                ? "Save class notes, code, formulas and reference files."
                : kind === "projects"
                  ? "Track milestones, bugs, links and development time."
                  : "Record your subjects by school year and term."}
            </p>
          </article>
        )}
        {list.map(([id, row]) => {
          const update = (data: Partial<Entry>) =>
            updateDoc(ref(id), data).catch((e) => report(e.message));
          return (
            <article className="glass-card" key={id}>
              <p className="metric-label">
                {row.pinned ? "Pinned · " : ""}
                {category(row)}
              </p>
              <h2>{row.title}</h2>
              <Content row={row} kind={kind} change={update} />
              <div className="flex flex-wrap gap-4 border-t border-emerald-300/15">
                <button onClick={() => update({ pinned: !row.pinned })}>
                  {row.pinned ? "Unpin" : "Pin"}
                </button>
                <button
                  onClick={() => {
                    edit(id);
                    window.scrollTo(0, 0);
                  }}
                >
                  Edit
                </button>
                <button
                  className="ml-auto text-rose-200"
                  onClick={() => {
                    if (confirm("Delete " + row.title + " permanently?"))
                      void deleteDoc(ref(id)).catch((e) => report(e.message));
                  }}
                >
                  Delete
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
function Estimates({ planner }: { planner: Planner }) {
  const books = useRecords<Book>("gradebooks");
  return (
    <details>
      <summary>Current course estimates</summary>
      {books.error}
      {courseList(planner.week.slots ?? [], books.rows ?? {}).map((c) => (
        <p key={c.subject} className="my-2">
          {c.title} · {c.rate === null ? "—" : c.rate.toFixed(1) + "%"}
        </p>
      ))}
      <p className="muted">Enter official grades separately in the archive.</p>
    </details>
  );
}
function Content({
  row: r,
  kind,
  change,
}: {
  row: Entry;
  kind: Kind;
  change?: (data: Partial<Entry>) => void;
}) {
  const tasks = r.tasks ?? [];
  const done = tasks.filter((t) => t.done).length;
  return (
    <>
      {kind === "archive" && (
        <>
          <p>
            {r.status} · {r.units} units · Final grade {r.grade || "—"}
          </p>
          {r.prereq && <p>Prerequisites · {r.prereq}</p>}
        </>
      )}
      {kind === "projects" && (
        <>
          <p>
            {r.stack} · {Math.floor(r.minutes / 60)}h {r.minutes % 60}m logged
          </p>
          {tasks.length > 0 && (
            <>
              <progress max={tasks.length} value={done} />
              <p>
                {done} / {tasks.length} tasks ·{" "}
                {Math.round((100 * done) / tasks.length)}%
              </p>
            </>
          )}
          {tasks.map((t, i) => (
            <button
              key={i}
              className="text-left"
              disabled={!change}
              aria-pressed={t.done}
              onClick={() =>
                change?.({
                  tasks: tasks.map((v, j) =>
                    i === j ? { ...v, done: !v.done } : v,
                  ),
                })
              }
            >
              {t.done ? "✓" : "○"} {t.text}
            </button>
          ))}
          {r.bugs && (
            <p className="whitespace-pre-wrap">Known bugs · {r.bugs}</p>
          )}
          {r.ideas && (
            <p className="whitespace-pre-wrap">Next steps · {r.ideas}</p>
          )}
        </>
      )}
      {r.body &&
        (kind === "notes" ? (
          <details>
            <summary>Read note</summary>
            <Suspense fallback="Loading…">
              <Preview text={r.body} />
            </Suspense>
          </details>
        ) : (
          <p className="whitespace-pre-wrap">{r.body}</p>
        ))}
      {url(r.link) && (
        <a href={url(r.link)} target="_blank" rel="noreferrer">
          {kind === "projects" ? "Open deployment" : "Open reference"}
        </a>
      )}
      {url(r.repo) && (
        <a href={url(r.repo)} target="_blank" rel="noreferrer">
          Repository
        </a>
      )}
      {r.file && (
        <a download={r.file.name} href={r.file.url}>
          Download {r.file.name}
        </a>
      )}
    </>
  );
}

function Editor({
  row: r,
  subjects,
  kind,
  save,
  close,
}: {
  row?: Entry;
  subjects: string[];
  kind: Kind;
  save: (r: Entry) => Promise<void>;
  close: () => void;
}) {
  const [busy, set] = useState(false);
  const [issue, report] = useState("");
  const [body, type] = useState(r?.body ?? "");
  const [attachment, keep] = useState(r?.file ?? null);
  const note = kind === "notes",
    project = kind === "projects",
    archive = kind === "archive";
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const data = new FormData(e.currentTarget);
    const get = (key: string) => String(data.get(key) ?? "").trim();
    set(true);
    report("");
    try {
      if (!get("title") || (archive && !get("year")))
        throw Error("Complete all required fields.");
      for (const field of ["repo", "link"])
        if (get(field) && !url(get(field)))
          throw Error("Use an https:// or http:// link.");
      let file = attachment;
      const upload = data.get("attachment");
      if (upload instanceof File && upload.size) {
        if (upload.size > 512000)
          throw Error("Use a reference link for files over 500 KB.");
        const link = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(Error("File could not be read."));
          reader.readAsDataURL(upload);
        });
        file = { name: upload.name, url: link };
      }
      const tasks = get("tasks")
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean)
        .map((text) => ({
          text,
          done: r?.tasks.find((t) => t.text === text)?.done ?? false,
        }));
      if (tasks.length > 150) throw Error("Use at most 150 tasks.");
      await save({
        title: get("title"),
        subject: get("subject") || "Personal",
        body,
        updated: Date.now(),
        pinned: r?.pinned ?? false,
        link: get("link"),
        repo: get("repo"),
        stack: get("stack"),
        bugs: get("bugs"),
        ideas: get("ideas"),
        minutes: Number(get("minutes")),
        tasks,
        year: get("year"),
        term: get("term"),
        grade: get("grade"),
        units: Number(get("units")),
        status: get("status"),
        prereq: get("prereq"),
        file,
      });
    } catch (e) {
      report(e instanceof Error ? e.message : "Could not save.");
      set(false);
    }
  }
  return (
    <article className="glass-card">
      <h2>
        {r ? "Edit" : "New"} {labels[kind]}
      </h2>
      <form className="grid gap-4 sm:grid-cols-2" onSubmit={submit}>
        <label>
          {archive ? "Full course name" : "Title"}
          <input
            name="title"
            required
            list={archive ? "subjects" : undefined}
            defaultValue={r?.title}
            maxLength={130}
          />
        </label>
        <datalist id="subjects">
          {subjects.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
        {note && (
          <label>
            Subject
            <input
              list="subjects"
              name="subject"
              placeholder="Personal"
              defaultValue={r?.subject}
              maxLength={120}
            />
          </label>
        )}
        {archive && (
          <>
            <label>
              School year
              <input
                required
                name="year"
                defaultValue={r?.year}
                placeholder="2026–2027"
                maxLength={30}
              />
            </label>
            <label>
              Term
              <select name="term" defaultValue={r?.term}>
                <option>First semester</option>
                <option>Second semester</option>
                <option>Third semester</option>
                <option>Summer</option>
              </select>
            </label>
            <label>
              Units
              <input
                name="units"
                required
                type="number"
                min="0"
                step=".1"
                max="99"
                defaultValue={r?.units}
              />
            </label>
            <label>
              Official grade
              <input
                name="grade"
                placeholder="e.g. 1.50 or Pass"
                maxLength={16}
                defaultValue={r?.grade}
              />
            </label>
            <label>
              Prerequisites
              <input name="prereq" maxLength={500} defaultValue={r?.prereq} />
            </label>
          </>
        )}
        {!note && (
          <label>
            Status
            <select name="status" defaultValue={r?.status}>
              {(archive
                ? ["Planned", "Enrolled", "Completed", "Retake"]
                : ["Planned", "In progress", "Paused", "Completed"]
              ).map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
        )}
        {project && (
          <>
            <label>
              Technology stack
              <input name="stack" maxLength={300} defaultValue={r?.stack} />
            </label>
            <label>
              Repository URL
              <input
                name="repo"
                type="url"
                maxLength={1500}
                defaultValue={r?.repo}
              />
            </label>
            <label>
              Development minutes
              <input
                name="minutes"
                type="number"
                min="0"
                max="999999"
                defaultValue={r?.minutes ?? 0}
              />
            </label>
            <label className="sm:col-span-2">
              Tasks · one per line
              <textarea
                name="tasks"
                maxLength={5000}
                defaultValue={r?.tasks.map((t) => t.text).join("\n")}
              />
            </label>
            <label>
              Known bugs
              <textarea maxLength={3000} name="bugs" defaultValue={r?.bugs} />
            </label>
            <label>
              Future improvements
              <textarea maxLength={3000} name="ideas" defaultValue={r?.ideas} />
            </label>
          </>
        )}
        <label className="sm:col-span-2">
          {note
            ? "Markdown · use $formula$ and fenced code blocks"
            : project
              ? "Description"
              : "Notes"}
          <textarea
            rows={note ? 10 : 3}
            value={body}
            onChange={(e) => type(e.target.value)}
            maxLength={40000}
          />
        </label>
        {note && body && (
          <details className="sm:col-span-2">
            <summary>Preview</summary>
            <Suspense fallback="Loading…">
              <Preview text={body} />
            </Suspense>
          </details>
        )}
        <label>
          {project ? "Deployment URL" : "Reference URL"}
          <input
            type="url"
            name="link"
            maxLength={1500}
            defaultValue={r?.link}
          />
        </label>
        {note && (
          <div>
            <label>
              Attachment · up to 500 KB
              <input
                type="file"
                name="attachment"
                accept=".pdf,.txt,.doc,.docx,.ppt,.pptx,.png,.jpg,.jpeg"
              />
            </label>
            {attachment && (
              <button type="button" onClick={() => keep(null)}>
                Remove {attachment.name}
              </button>
            )}
          </div>
        )}
        {issue && (
          <p className="text-amber-200 sm:col-span-2" role="alert">
            {issue}
          </p>
        )}
        <div className="flex gap-4 sm:col-span-2">
          <button className="save" disabled={busy}>
            {busy ? "Sync pending…" : "Save " + labels[kind]}
          </button>
          <button type="button" onClick={close}>
            {busy ? "Close" : "Cancel"}
          </button>
        </div>
      </form>
    </article>
  );
}
