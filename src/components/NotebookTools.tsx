"use client";
import { Component, useState, useEffect, type ReactNode } from "react";
import type { Workspace } from "@/hooks/useNotes";
import { block, markdown, type Note } from "@/types/notes";
import { doc, setDoc, deleteDoc } from "firebase/firestore";
import { useRecords } from "@/hooks/useRecords";
import { ownerCollection, getWorkspaceUid } from "@/lib/firebase";
import { Modal } from "./NotesSidebar";

export function downloadFile(
  data: BlobPart,
  name: string,
  type = "application/octet-stream",
) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([data], { type }));
  a.download = name.replace(/[\\/:*?"<>|]/g, "-");
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
export class Recovery extends Component<
  { note: Note; children: ReactNode; history: () => void },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    const n = this.props.note;
    return this.state.failed ? (
      <div className="glass-card m-auto">
        <h2>We couldn’t read this document</h2>
        <p>
          The original is preserved. Download it or open a previous revision.
        </p>
        <button
          onClick={() => downloadFile(JSON.stringify(n), "original.json")}
        >
          Download original
        </button>
        <button onClick={() => downloadFile(markdown(n), "recovery.txt")}>
          Save text
        </button>
        <button onClick={this.props.history}>History</button>{" "}
        <a href="#notes">Back to Notes</a>
      </div>
    ) : (
      this.props.children
    );
  }
}
type Props = {
  w: Workspace;
  sid: string;
  open: (id: string) => void;
  close: () => void;
  note?: Note;
};
export function Versions({ w, sid, open, close, note }: Props) {
  const [items, set] = useState<Awaited<ReturnType<Workspace["history"]>>>([]),
    [status, msg] = useState("Loading…");
  function load() {
    w.history(note?.id)
      .then((x) => {
        set(x);
        msg(x.length ? "" : "Nothing here yet.");
      })
      .catch(() => msg("Unable to load. Check your connection."));
  }
  useEffect(load, [note?.id]);
  return (
    <Modal title={note ? "Version history" : "Trash"} close={close}>
      <p>
        Restore opens a separate copy.{" "}
        {note
          ? "Eight recent automatic checkpoints plus named versions."
          : "Deleted pages stay here until you remove them."}
      </p>
      {note && (
        <button
          disabled={w.dirty(note.id) || w.blank(note.id)}
          onClick={async () => {
            const name = prompt("Name this version");
            if (name)
              try {
                await w.checkpoint(note, name);
                load();
              } catch {
                msg("Could not save this version.");
              }
          }}
        >
          Save named version
        </button>
      )}
      <p role="status">{status}</p>
      {items.map(({ n, key, label, time }) => (
        <details key={key}>
          <summary>
            {label || n.title || "Untitled"} · {new Date(time).toLocaleString()}
          </summary>
          <p className="whitespace-pre-wrap max-h-48 overflow-auto">
            {markdown(n)}
          </p>
          <button
            onClick={() =>
              open(
                w.create(
                  w.subjects.some((s) => s.id === n.subjectId)
                    ? n.subjectId
                    : sid,
                  null,
                  n,
                ),
              )
            }
          >
            Restore copy
          </button>
          <button
            onClick={() => downloadFile(JSON.stringify(n), "backup.json")}
          >
            Download
          </button>
          {!note && (
            <button
              onClick={async () => {
                if (confirm("Permanently remove this trashed copy?"))
                  try {
                    await w.purge(key);
                    load();
                  } catch {
                    msg("Could not remove this copy.");
                  }
              }}
            >
              Remove forever
            </button>
          )}
        </details>
      ))}
    </Modal>
  );
}
const layouts: Record<string, string[]> = {
  Lecture: ["Topic", "Key ideas", "Examples", "Questions", "Summary"],
  Cornell: ["Cues", "Lecture notes", "Summary", "Recall questions"],
  "Problem set": ["Given", "Find", "Solution", "Answer", "Check"],
  "Lab report": [
    "Objective",
    "Materials",
    "Procedure",
    "Results",
    "Discussion",
    "Conclusion",
    "References",
  ],
  "Research paper": [
    "Abstract",
    "Introduction",
    "Methods",
    "Results",
    "Discussion",
    "References",
  ],
  Programming: [
    "Problem",
    "Algorithm",
    "Implementation",
    "Test cases",
    "Complexity",
  ],
  "Group project": [
    "Members",
    "Deliverables",
    "Roles",
    "Milestones",
    "Decisions",
  ],
  "Exam reviewer": [
    "Learning objectives",
    "Key concepts",
    "Practice questions",
    "Answers",
    "Weak areas",
  ],
};
export function SaveTemplate({
  note,
  close,
}: {
  note: Note;
  close: () => void;
}) {
  const [name, set] = useState(note.title),
    [issue, msg] = useState("");
  return (
    <Modal title="Save as template" close={close}>
      <p>
        This saves a private copy of the page body and page settings. Separate
        attachments are excluded.
      </p>
      <input
        aria-label="Template name"
        value={name}
        onChange={(e) => set(e.target.value)}
      />
      <button
        disabled={!name.trim()}
        onClick={async () => {
          try {
            const { link, file, conflictOf, ...rest } = note;
            await setDoc(doc(ownerCollection("noteTemplates")), {
              ...rest,
              title: name.trim(),
            });
            close();
          } catch {
            msg("Template could not be saved.");
          }
        }}
      >
        Save template
      </button>
      <p role="status">{issue}</p>
    </Modal>
  );
}
export function NotebookTools({ w, sid, open, close }: Props) {
  const saved = useRecords<Note>("noteTemplates");
  const [template, pick] = useState("Lecture"),
    [text, edit] = useState(""),
    [name, title] = useState(""),
    [error, msg] = useState("");
  const [imported, set] = useState<Note[]>([]),
    [all, scope] = useState(false);
  const course = w.subjects.find((s) => s.id === sid)?.name || "General";
  const scratch = "scratch:" + getWorkspaceUid();
  const date = new Date().toLocaleDateString("en-CA", {
    timeZone: "Asia/Manila",
  });
  const [instructor, teacher] = useState("");
  const preview = [
    course,
    date,
    instructor,
    ...layouts[template].map((x) => "## " + x),
  ]
    .filter(Boolean)
    .join("\n\n");
  function make(t: string, value: string) {
    const n = {
      title: t,
      blocks: value.split(/\r?\n/).map((line) => ({
        ...block(),
        ...(/^#{1,3} /.test(line)
          ? {
              type: ("h" + line.indexOf(" ")) as "h1",
              text: line.slice(line.indexOf(" ") + 1),
            }
          : { text: line }),
      })),
      icon: "",
    } as Note;
    const id = w.create(sid, null, n);

    open(id);
  }
  async function backup() {
    try {
      const { zipSync, strToU8 } = await import("fflate");
      const list = w.notes.filter((n) => all || n.subjectId === sid);
      const files: Record<string, Uint8Array> = {
        "manifest.json": strToU8(
          JSON.stringify({
            version: 1,
            subjects: w.subjects.filter((s) => all || s.id === sid),
            notes: list,
          }),
        ),
      };
      list.forEach(
        (n, i) => (files["pages/" + (i + 1) + ".md"] = strToU8(markdown(n))),
      );
      downloadFile(zipSync(files, { level: 1 }).slice().buffer, "Notebook.zip");
    } catch {
      msg("Could not build the archive. Try a smaller notebook.");
    }
  }
  return (
    <Modal title="Notebook tools" close={close}>
      <h3>New paper · {course}</h3>
      <select value={template} onChange={(e) => pick(e.target.value)}>
        {Object.keys(layouts).map((x) => (
          <option key={x}>{x}</option>
        ))}
      </select>
      <input
        placeholder="Instructor (optional)"
        value={instructor}
        onChange={(e) => teacher(e.target.value)}
      />
      <details>
        <summary>Preview layout</summary>
        <pre>{preview}</pre>
      </details>
      <button onClick={() => make(template + " · " + date, preview)}>
        Use layout
      </button>
      {Object.entries(saved.rows || {}).map(([id, n]) => (
        <div key={id}>
          <button onClick={() => open(w.create(sid, null, n))}>
            Use {n.title}
          </button>
          <button
            onClick={() => {
              if (confirm("Delete this template?"))
                void deleteDoc(doc(ownerCollection("noteTemplates"), id)).catch(
                  () => msg("Delete failed"),
                );
            }}
          >
            Remove
          </button>
        </div>
      ))}
      <h3>Backup & import</h3>
      <select onChange={(e) => scope(e.target.value === "all")}>
        <option>{course}</option>
        <option value="all">All notebooks</option>
      </select>
      <button onClick={backup}>
        Download ZIP with original pages and Markdown
      </button>
      <p>
        Import text, Word text, basic Markdown or an Alwyn backup. Each import
        creates copies in {course}. Check duplicates first.
      </p>
      <input
        type="file"
        accept=".txt,.md,.zip,.docx"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          set([]);
          edit("");
          msg("");
          try {
            if (file.size > 20000000) throw Error();
            if (file.name.toLowerCase().endsWith(".docx")) {
              const { unzipSync, strFromU8 } = await import("fflate");
              const xml = unzipSync(new Uint8Array(await file.arrayBuffer()), {
                filter: (f) =>
                  f.name === "word/document.xml" && f.originalSize < 3000000,
              });
              const data = new DOMParser().parseFromString(
                strFromU8(xml["word/document.xml"]),
                "application/xml",
              );
              const lines = Array.from(
                data.getElementsByTagNameNS("*", "p"),
                (p) =>
                  Array.from(
                    p.getElementsByTagNameNS("*", "t"),
                    (t) => t.textContent,
                  ).join(""),
              );
              if (!lines.length) throw Error();
              title(file.name);
              edit(lines.join("\n"));
              msg(
                "Word text preview only. Formatting, page layout, comments and images are excluded.",
              );
            } else if (file.name.endsWith(".zip")) {
              const { unzipSync, strFromU8 } = await import("fflate");
              const bytes = unzipSync(
                new Uint8Array(await file.arrayBuffer()),
                {
                  filter: (f) =>
                    f.name === "manifest.json" && f.originalSize < 30000000,
                },
              );
              const data = JSON.parse(strFromU8(bytes["manifest.json"]));
              if (
                data.version !== 1 ||
                !Array.isArray(data.notes) ||
                !data.notes.every(
                  (n: Note) =>
                    typeof n.title === "string" &&
                    Array.isArray(n.blocks) &&
                    n.blocks.every((b) => typeof b.text === "string") &&
                    (!n.rich || JSON.parse(n.rich).type === "doc"),
                )
              )
                throw Error();
              set(data.notes);
            } else {
              title(file.name);
              edit(await file.text());
            }
          } catch {
            msg("Invalid or oversized backup.");
          }
        }}
      />
      <button
        onClick={() => {
          title("Scratchpad · " + date);
          edit(sessionStorage.getItem(scratch) || "");
          set([]);
          if (!sessionStorage.getItem(scratch))
            msg("No session scratchpad for this account.");
        }}
      >
        Load offline scratchpad
      </button>
      {sessionStorage.getItem(scratch) && (
        <button
          onClick={() => {
            if (confirm("Clear this tab’s scratchpad after saving a copy?")) {
              sessionStorage.removeItem(scratch);
              msg("Scratchpad cleared.");
            }
          }}
        >
          Clear scratchpad
        </button>
      )}
      {text && (
        <>
          <textarea
            rows={6}
            value={text}
            onChange={(e) => edit(e.target.value)}
          />
          <button onClick={() => make(name, text)}>Import {name}</button>
        </>
      )}
      {imported.map((n, i) => (
        <button key={i} onClick={() => open(w.create(sid, null, n))}>
          Import {n.title}{" "}
          {w.notes.some((x) => x.title === n.title) ? "(duplicate)" : ""}
        </button>
      ))}
      <p role="alert">{error}</p>
    </Modal>
  );
}
