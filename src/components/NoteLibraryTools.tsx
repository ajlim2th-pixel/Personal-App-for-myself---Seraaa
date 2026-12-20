"use client";

import { memo, useState } from "react";
import { FolderInput, Trash2, X } from "lucide-react";
import type { Workspace } from "@/hooks/useNotes";
import type { Note } from "@/types/notes";
import { Modal } from "./NotesSidebar";

// The editor stores a searchable Markdown projection alongside the rich document.
// Use just its first lines so previews never load external images or another editor.
export const NoteThumbnail = memo(function NoteThumbnail({
  note,
  color,
}: {
  note: Note;
  color?: string;
}) {
  const lines = note.blocks
    .slice(0, 9)
    .flatMap((b) => {
      const text = b.text.slice(0, 480);
      if (b.type === "table") return ["|"];
      if (b.type.startsWith("h")) return ["# " + text];
      if (b.type === "bullet" || b.type === "todo") return ["• " + text];
      return text.split("\n");
    })
    .filter((t) => t.trim())
    .slice(0, 9);
  return (
    <span className="note-preview" aria-hidden="true">
      <span
        className="note-sheet"
        style={{ borderTopColor: color || "#34d399" }}
      >
        <span className="note-mini">
          <b>{note.title || note.file?.name || "Untitled"}</b>
          {lines.map((text, i) =>
            text.startsWith("|") ? (
              <span className="note-mini-grid" key={i} />
            ) : /^#{1,6} /.test(text) ? (
              <b key={i}>{text.replace(/^#+ /, "")}</b>
            ) : (
              <span key={i}>
                {text
                  .replace(/!\[([^\]]*)\]\([^)]*\)/g, "[$1]")
                  .replace(/\*\*|~~/g, "")}
              </span>
            ),
          )}
        </span>
      </span>
      {note.icon && <span className="note-emoji">{note.icon}</span>}
    </span>
  );
});

export function SelectionBar({
  w,
  selected,
  cancel,
  done,
}: {
  w: Workspace;
  selected: Note[];
  cancel: () => void;
  done: (message: string) => void;
}) {
  const [mode, setMode] = useState<"move" | "delete" | null>(null);
  const count = selected.length;
  const label = count + (count === 1 ? " note" : " notes");
  const blocked = w.busy || !count;
  const ids = new Set(selected.map((n) => n.id));
  const extra = w.notes.filter(
    (n) =>
      n.parentId && ids.has(n.parentId) && !ids.has(n.id) && !w.blank(n.id),
  ).length;
  const close = () => {
    if (!w.busy) setMode(null);
  };
  async function apply(destination?: string) {
    if (!mode || blocked) return;
    if (await w.organize(selected, mode, destination))
      done(mode === "move" ? "Notes moved" : "");
  }
  return (
    <>
      <div className="note-bulk" role="group" aria-label="Selected notes">
        <button
          onClick={cancel}
          disabled={w.busy}
          aria-label="Cancel selection"
        >
          <X size={19} />
        </button>
        <strong role="status">{count} selected</strong>
        <button disabled={blocked} onClick={() => setMode("move")}>
          <FolderInput size={17} />
          Move
        </button>
        <button
          className="nb-danger"
          disabled={blocked}
          onClick={() => setMode("delete")}
        >
          <Trash2 size={17} />
          Delete
        </button>
      </div>
      {mode && (
        <Modal
          title={mode === "delete" ? "Delete " + label + "?" : "Move " + label}
          close={close}
        >
          <div className="note-commands">
            {mode === "delete" ? (
              <>
                <p>
                  You can restore these notes from Trash.{" "}
                  {extra > 0 &&
                    "Unselected subpages will stay in their subject."}
                </p>
                <button
                  className="nb-danger"
                  disabled={blocked}
                  onClick={() => void apply()}
                >
                  <Trash2 size={17} />
                  Move to Trash
                </button>
                <button disabled={w.busy} onClick={close}>
                  Cancel
                </button>
              </>
            ) : (
              <>
                {extra > 0 && <p>Subpages move with their parent.</p>}
                {w.subjects.map((s) => (
                  <button
                    key={s.id}
                    disabled={
                      blocked || selected.every((n) => n.subjectId === s.id)
                    }
                    onClick={() => void apply(s.id)}
                  >
                    {s.icon} {s.name}
                  </button>
                ))}
              </>
            )}
            {w.error && <p role="alert">{w.error}</p>}
          </div>
        </Modal>
      )}
    </>
  );
}
