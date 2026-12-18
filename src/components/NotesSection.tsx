"use client";

import { useKitty } from "./KittyTheme";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNotes, type Workspace } from "@/hooks/useNotes";
import { courseName, courseId } from "@/lib/courses";
import { block, bytes, markdown, pack, type Note } from "@/types/notes";
import {
  SaveTemplate,
  NotebookTools,
  Versions,
  Recovery,
} from "./NotebookTools";
import { Search } from "lucide-react";
import NotesSidebar, { Modal } from "./NotesSidebar";
import { lazy, Suspense } from "react";
import "../app/paper.css";
const PaperEditor = lazy(() => import("./PaperEditor"));

const glass =
  "bg-[#091914]/80 backdrop-blur-md border border-emerald-500/25 rounded-2xl";
const link = (id: string) => "#notes/" + encodeURIComponent(id);
const label = (n: Note) =>
  n.title ||
  n.blocks[0]?.text
    ?.replace(/^#+\s*/, "")
    .split("\n")[0]
    .slice(0, 70) ||
  "Untitled";
const time = (t: number) =>
  t
    ? new Date(t).toLocaleString("en-PH", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "Asia/Manila",
      })
    : "Unknown";
function general(w: Workspace) {
  return (
    w.subjects.find((s) => s.name.toLowerCase() === "general")?.id ||
    w.addSubject("General")
  );
}
function fuzzy(text: string, q: string) {
  const s = text.toLowerCase();
  if (!q) return 0;
  const exact = s.indexOf(q);
  if (exact >= 0) return Math.min(exact, 99);
  let i = -1,
    start = -1;
  for (const ch of q) {
    i = s.indexOf(ch, i + 1);
    if (i < 0) return Infinity;
    if (start < 0) start = i;
  }
  return 100 + Math.min(100, i - start);
}
type Result = {
  id: string;
  name: string;
  sub: string;
  subject: boolean;
  score: number;
};
function Switcher({
  w,
  pick,
  close,
}: {
  w: Workspace;
  pick: (r: Result) => void;
  close: () => void;
}) {
  const [text, type] = useState(""),
    [index, set] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const data = useMemo(
    () =>
      w.notes.map((n) => ({
        n,
        body: markdown(n, false) + " " + (n.tags || []).join(" "),
        sub: w.subjects.find((s) => s.id === n.subjectId)?.name || "",
      })),
    [w.notes, w.subjects],
  );
  const q = text.toLowerCase().trim();
  const results: Result[] = [
    ...w.subjects.map((s) => ({
      id: s.id,
      name: s.name,
      sub: "Subject",
      subject: true,
      score: q ? fuzzy(s.name, q) : 1,
    })),
    ...data.map(({ n, body, sub }) => ({
      id: n.id,
      name: label(n),
      sub:
        q && body.toLowerCase().includes(q)
          ? sub +
            " · " +
            body.slice(
              Math.max(0, body.toLowerCase().indexOf(q) - 20),
              body.toLowerCase().indexOf(q) + 55,
            )
          : sub,
      subject: false,
      score: Math.min(
        fuzzy(label(n), q),
        210 + fuzzy(sub, q),
        420 + fuzzy(body, q),
      ),
    })),
  ]
    .filter((r) => Number.isFinite(r.score))
    .sort((a, b) => a.score - b.score);
  const at = Math.min(index, Math.max(0, results.length - 1));
  useEffect(() => {
    list.current?.children[at]?.scrollIntoView({ block: "nearest" });
  }, [at, q]);
  return (
    <Modal title="Jump to a page or subject" close={close}>
      <input
        type="search"
        aria-label="Find notes"
        placeholder="Search titles, subjects and text"
        value={text}
        onChange={(e) => {
          type(e.target.value);
          set(0);
        }}
        onKeyDown={(e) => {
          if (!results.length || e.nativeEvent.isComposing) return;
          if (e.key === "Enter") {
            e.preventDefault();
            pick(results[at]);
          }
          if (e.key === "ArrowUp" || e.key === "ArrowDown") {
            e.preventDefault();
            set(
              (at + (e.key === "ArrowDown" ? 1 : -1) + results.length) %
                results.length,
            );
          }
        }}
      />
      <div
        className="nb-results"
        ref={list}
        role="listbox"
        aria-label="Results"
      >
        {results.map((r, i) => (
          <button
            key={String(r.subject) + r.id}
            role="option"
            aria-selected={i === at}
            onClick={() => pick(r)}
          >
            <span>{r.name}</span>
            <small>{r.sub}</small>
          </button>
        ))}
      </div>
      {!results.length && <p>No matches</p>}
    </Modal>
  );
}

const shortcuts = [
  ["K", "Quick switcher"],
  ["\\", "Toggle sidebar"],
  ["S", "Save now"],
  ["/", "Shortcuts"],
  ["Alt + N", "New page"],
  ["F / H", "Find / replace"],
  ["B / I / U", "Bold, italic, underline"],
  ["P", "Print or save PDF"],
  ["Z / Shift + Z", "Undo / redo"],
];
function WorkspaceView({ w, id }: { w: Workspace; id: string }) {
  const frame = useRef<HTMLDivElement>(null);
  const kitty = useKitty();
  const [narrow, setNarrow] = useState(false),
    [side, show] = useState(true);
  const [modal, setModal] = useState(id === "find" ? "search" : "");
  const [drawer, setDrawer] = useState(false);
  const [chosen, choose] = useState("");
  const [toast, tell] = useState("");
  const note = w.notes.find((n) => n.id === id);
  const subject =
    w.subjects.find((s) => s.id === (note?.subjectId || chosen)) ||
    w.subjects.find((s) => s.name === "General") ||
    w.subjects[0];
  const sid = subject?.id || "";
  useEffect(() => {
    if (id !== "lecture" || !w.ready) return;
    const key = "startLecture";
    const data = sessionStorage.getItem(key);
    if (!data) return;
    sessionStorage.removeItem(key);
    const { subject, date, catchUp } = JSON.parse(data);
    const title = courseName(subject);
    const group =
      w.subjects.find(
        (s) => courseId(s.name) === courseId(subject) || s.name === title,
      )?.id || w.addSubject(title);
    const copy = {
      title: title + " · " + date + (catchUp ? " · Catch-up" : ""),
      icon: "",
      blocks: (catchUp
        ? [
            "Request lecture notes",
            "Check assignments",
            "Plan replacement study time",
          ]
        : ["Key ideas", "Examples", "Questions"]
      ).map((text) => ({
        ...block(),
        text,
        type: catchUp ? "todo" : "h2",
        checked: false,
      })),
    } as Note;
    open(w.create(group, null, copy));
  }, [id, w.ready]);
  const parent = w.notes.find((n) => n.id === note?.parentId);
  const kids = w.notes.filter((n) => n.parentId === id);
  const landing = !note && !chosen;
  const [filter, filterBy] = useState("Recent"),
    [sort, order] = useState("Newest"),
    [limit, more] = useState(30);
  const visiblePages = w.notes
    .filter(
      (n) =>
        (landing || n.subjectId === sid) &&
        !w.blank(n.id) &&
        (filter === "Pinned"
          ? n.isPinned
          : filter === "Offline"
            ? w.dirty(n.id)
            : filter === "Recovered"
              ? !!n.conflictOf
              : true),
    )
    .sort((a, b) =>
      sort === "Title"
        ? label(a).localeCompare(label(b))
        : sort === "Oldest"
          ? a.updatedAt - b.updatedAt
          : b.updatedAt - a.updatedAt,
    );
  const dirty = note && w.dirty(id);
  const size = useMemo(
    () => (note ? bytes(pack(note, subject?.name || "")) : 0),
    [note, subject],
  );
  function open(target: string) {
    if (target !== id) w.discardBlank(id);
    w.flush();
    setDrawer(false);
    setModal("");
    if (narrow) show(false);
    window.location.hash = target ? link(target) : "#notes";
  }
  function selectSubject(key: string) {
    choose(key);
    open("");
    if (!narrow) show(true);
  }
  function create(key = sid, parentId: string | null = null, copy?: Note) {
    if (!w.ready || w.busy) return;
    open(w.create(key || general(w), parentId, copy));
  }
  useLayoutEffect(() => {
    const mq = matchMedia("(max-width: 959px)");
    const resize = () => {
      setNarrow(mq.matches);
      show(!mq.matches);
    };
    resize();
    mq.addEventListener("change", resize);
    const el = frame.current!,
      vv = window.visualViewport;
    function fit() {
      const keyboard = !!vv && innerHeight - vv.height > 110;
      el.style.setProperty("--height", vv ? vv.height + "px" : "100dvh");
      el.style.setProperty("--top", (vv?.offsetTop || 0) + "px");
      el.dataset.keyboard = String(keyboard);
      if (
        keyboard &&
        el.contains(document.activeElement) &&
        document.activeElement?.matches("input,textarea")
      )
        document.activeElement?.scrollIntoView({ block: "nearest" });
    }
    fit();
    vv?.addEventListener("resize", fit);
    vv?.addEventListener("scroll", fit);
    window.addEventListener("resize", fit);
    return () => {
      mq.removeEventListener("change", resize);
      vv?.removeEventListener("resize", fit);
      vv?.removeEventListener("scroll", fit);
      window.removeEventListener("resize", fit);
    };
  }, []);
  useEffect(() => {
    if (id === "find") setModal("search");
    return () => w.flush(id);
  }, [id]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => tell(""), 2600);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.defaultPrevented || e.isComposing) return;
      if (
        e.target instanceof Element &&
        e.target !== document.body &&
        !frame.current?.contains(e.target) &&
        !e.target.closest(".nb-nav")
      )
        return;
      if (note && !modal && e.key === "Escape") {
        setDrawer(false);
        return;
      }
      if (e.key === "Escape" && !modal && side && narrow) {
        show(false);
        return;
      }
      if (!e.ctrlKey && !e.metaKey) return;
      const k = e.key.toLowerCase();
      if (k === "k" && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        setModal("search");
      } else if (k === "/" && !e.altKey) {
        e.preventDefault();
        setModal(modal === "help" ? "" : "help");
      } else if (k === "s" && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        w.flush();
        if (!dirty) tell("No pending edits");
      } else if (!modal && k === "\\") {
        e.preventDefault();
        if (note) setDrawer(!drawer);
        else show(!side);
      } else if (!modal && e.altKey && (e.code === "KeyN" || k === "n")) {
        e.preventDefault();
        create();
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  async function copy(n: Note) {
    try {
      await navigator.clipboard.writeText(markdown(n));
      tell("Markdown copied without images");
    } catch {
      setModal("copy");
    }
  }
  function download(n: Note) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([markdown(n)], { type: "text/markdown;charset=utf-8" }),
    );
    a.download = label(n).replace(/[\\/:*?"<>|]/g, "-") + ".md";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }
  function patch(data: Partial<Note>) {
    if (note) w.change({ ...note, ...data });
  }
  const status = w.blank(id)
    ? "New"
    : w.failures[id]
      ? "Retry"
      : dirty
        ? !w.online
          ? "On device"
          : "Saving…"
        : note?.conflictOf
          ? "Recovered"
          : !w.online || w.cached
            ? "Cached"
            : "Synced";
  return (
    <div ref={frame} className="nb-screen" data-paper={!!note}>
      <div className={note ? "paper-shell" : "nb-frame " + glass}>
        {(note ? drawer : side && narrow) && (
          <button
            className="nb-scrim"
            aria-label="Close sidebar"
            onClick={() => (note ? setDrawer(false) : show(false))}
          />
        )}
        {(note ? drawer : side) && (
          <NotesSidebar
            w={w}
            sid={sid}
            selected={id}
            open={open}
            choose={selectSubject}
            create={create}
            search={() => setModal("search")}
            close={() => (note ? setDrawer(false) : show(false))}
          />
        )}
        {note ? (
          <Suspense fallback={<p>Opening document…</p>}>
            <Recovery
              key={note.id}
              note={note}
              history={() => setModal("history")}
            >
              <PaperEditor
                key={note.id}
                note={note}
                patch={patch}
                status={status}
                save={() => w.flush(id)}
                exit={() => selectSubject(sid)}
                browse={() => setDrawer(true)}
                size={size}
                w={w}
                modal={setModal}
                notify={tell}
                create={() => create()}
                subpage={() => create(sid, id)}
                duplicate={() => create(sid, note.parentId, note)}
                copy={() => void copy(note)}
                download={() => download(note)}
                open={open}
                parent={parent}
                kids={kids}
              />
            </Recovery>
          </Suspense>
        ) : (
          <main className="nb-page" inert={side && narrow}>
            <header className="nb-head">
              <div className="nb-between">
                <button
                  aria-label="Toggle sidebar"
                  aria-expanded={side}
                  onClick={() => show(!side)}
                >
                  ☰
                </button>
                <button className="nb-name" onClick={() => selectSubject(sid)}>
                  {landing ? "Notes" : subject?.name || "Notes"} / Pages
                </button>
                <button
                  aria-label="Search notes"
                  onClick={() => setModal("search")}
                >
                  <Search size={18} />
                </button>
                <button
                  aria-label="Keyboard shortcuts"
                  onClick={() => setModal("help")}
                >
                  ⌘/
                </button>
              </div>
            </header>
            {w.error && (
              <button
                role="alert"
                className="nb-danger"
                onClick={() => w.warn("")}
              >
                {w.error} ×
              </button>
            )}
            {w.busy && <p role="status">Updating pages…</p>}
            <div key={id} className="nb-scroll" inert={w.busy}>
              <div className="max-w-3xl mx-auto">
                <h1>{landing ? "Notes" : subject?.name || "Notes"}</h1>
                {!w.ready && (
                  <p>
                    {w.online
                      ? "Loading notes…"
                      : "Connect once to initialize subjects."}
                  </p>
                )}
                <div className="nb-row">
                  <button disabled={!w.ready} onClick={() => create()}>
                    + New note {landing ? "" : "in " + subject?.name}
                  </button>
                  <button onClick={() => setModal("templates")}>
                    New paper & import
                  </button>
                  <button onClick={() => show(true)}>Subjects</button>
                  <button onClick={() => setModal("trash")}>Trash</button>
                  {w.undo && <button onClick={w.undo}>Undo delete</button>}
                </div>
                {!landing && (
                  <button onClick={() => selectSubject("")}>All notes</button>
                )}
                <div className="nb-row">
                  <select
                    aria-label="Show notes"
                    value={filter}
                    onChange={(e) => filterBy(e.target.value)}
                  >
                    {["Recent", "Pinned", "Offline", "Recovered"].map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                  <select
                    aria-label="Sort by"
                    value={sort}
                    onChange={(e) => order(e.target.value)}
                  >
                    {["Newest", "Oldest", "Title"].map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                  <small role="status">
                    {w.pending} pending ·{" "}
                    {!w.online || w.cached
                      ? "Cached"
                      : w.lastSync
                        ? "Synced " + new Date(w.lastSync).toLocaleTimeString()
                        : "Connecting"}
                  </small>
                </div>
                <div className="nb-recent">
                  <h2>{landing ? "Recently edited" : "Pages"}</h2>
                  {w.ready && !visiblePages.length && (
                    <p>
                      Use Insert or type / for headings, checklists and tables.
                    </p>
                  )}
                  {visiblePages.slice(0, limit).map((n) => (
                    <button
                      title={label(n) + " · " + time(n.updatedAt)}
                      className="nb-between"
                      key={n.id}
                      onClick={() => open(n.id)}
                    >
                      <span>{n.isPinned ? (kitty ? "♥" : "★") : n.icon || "▤"}</span>
                      <span className="nb-name">
                        <strong>{label(n)}</strong>
                        <small>
                          {w.dirty(n.id) ? "Draft · " : ""}
                          {w.subjects.find((s) => s.id === n.subjectId)?.name}
                        </small>
                      </span>
                      <small>
                        {new Date(n.updatedAt).toLocaleDateString("en-US", {
                          month: "short",
                          day: "numeric",
                        })}
                      </small>
                    </button>
                  ))}
                  {visiblePages.length > limit && (
                    <button onClick={() => more(limit + 30)}>More notes</button>
                  )}
                </div>
              </div>
            </div>
          </main>
        )}
        {toast && (
          <div className="nb-toast" role="status">
            {toast}
          </div>
        )}
      </div>
      {modal === "templates" && (
        <NotebookTools w={w} sid={sid} open={open} close={() => setModal("")} />
      )}
      {modal === "template" && note && (
        <SaveTemplate note={note} close={() => setModal("")} />
      )}
      {(modal === "history" || modal === "trash") && (
        <Versions
          note={modal === "history" ? note : undefined}
          w={w}
          sid={sid}
          open={open}
          close={() => setModal("")}
        />
      )}
      {modal === "search" && (
        <Switcher
          w={w}
          close={() => setModal("")}
          pick={(r) => (r.subject ? selectSubject(r.id) : open(r.id))}
        />
      )}
      {modal === "help" && (
        <Modal title="Keyboard shortcuts" close={() => setModal("")}>
          {shortcuts.map(([key, label]) => (
            <p key={key}>
              <kbd>⌘ / Ctrl + {key}</kbd>　{label}
            </p>
          ))}
          <p>
            Use Insert for images, tables and other blocks. Type # or - followed
            by a space for a heading or list.
          </p>
          <p>
            Tab and Shift + Tab indent lists. Shift + Enter adds a line. Enter
            in code keeps the newline.
          </p>
        </Modal>
      )}
      {modal === "icon" && note && (
        <Modal title="Page icon" close={() => setModal("")}>
          {["📚", "🧠", "💡", "🔬", "🧮", "⚙️", "📝", "📐", "🎯", "🌱", ""].map(
            (x) => (
              <button
                key={x}
                onClick={() => {
                  patch({ icon: x });
                  setModal("");
                }}
              >
                {x || "Remove"}
              </button>
            ),
          )}
          <input
            aria-label="Custom emoji"
            maxLength={12}
            value={note.icon}
            onChange={(e) => patch({ icon: e.target.value })}
          />
        </Modal>
      )}
      {modal === "copy" && note && (
        <Modal title="Select and copy Markdown" close={() => setModal("")}>
          <textarea
            rows={8}
            readOnly
            value={markdown(note)}
            onFocus={(e) => e.target.select()}
          />
        </Modal>
      )}
      {modal === "delete" && note && (
        <Modal title="Delete this page?" close={() => setModal("")}>
          <p>
            {label(note)} will move to Trash. Subpages will move to the top of
            the subject.
          </p>
          <button
            disabled={w.busy}
            className="nb-danger"
            onClick={async () => {
              if (await w.organize(note, "delete")) selectSubject(sid);
            }}
          >
            Delete page
          </button>
          <button onClick={() => setModal("")}>Cancel</button>
          {w.error && <p role="alert">{w.error}</p>}
        </Modal>
      )}
    </div>
  );
}

export default function NotesSection({ page }: { page: string | null }) {
  const w = useNotes(page === null);
  if (page !== null && typeof document !== "undefined")
    return createPortal(<WorkspaceView w={w} id={page} />, document.body);
  return (
    <article className={"nb-card pointer-events-auto col-span-full " + glass}>
      <div className="nb-between">
        <h2>Notes</h2>
        <button
          disabled={!w.ready}
          onClick={() => {
            window.location.hash = link(w.create(general(w)));
          }}
        >
          + Quick Note
        </button>
      </div>
      <p>
        {w.ready
          ? w.subjects.length +
            " subjects · " +
            (w.total ??
              w.notes.filter((n) => !w.dirty(n.id) && !w.blank(n.id)).length) +
            " saved notes"
          : "Loading your notes…"}
      </p>
      {w.error && <p role="alert">{w.error}</p>}
      {w.notes
        .filter((n) => !w.blank(n.id))
        .slice(0, 3)
        .map((n) => (
          <a key={n.id} className="nb-between" href={link(n.id)}>
            <span>
              {n.icon || "▤"} {label(n)}
            </span>
            <small>{time(n.updatedAt)}</small>
          </a>
        ))}
    </article>
  );
}
