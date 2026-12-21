"use client";

import { PanelLeftClose, Search } from "lucide-react";
import NoteRow from "./NoteRow";
import { useKitty } from "./KittyTheme";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Workspace } from "@/hooks/useNotes";
import { colors, type Note, type Subject } from "@/types/notes";

export function Modal({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    d.querySelector("input")?.focus();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      className="nb-modal"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <div className="nb-between">
        <strong>{title}</strong>
        <button aria-label="Close dialog" onClick={close}>
          ×
        </button>
      </div>
      {children}
    </dialog>
  );
}
type Props = {
  w: Workspace;
  sid: string;
  selected: string;
  open: (id: string) => void;
  choose: (id: string) => void;
  create: (sid: string, parent?: string) => void;
  search: () => void;
  close: () => void;
};

export default function NotesSidebar({
  w,
  sid,
  selected,
  open,
  choose,
  create,
  search,
  close,
}: Props) {
  const kitty = useKitty();
  const [fold, setFold] = useState<Record<string, boolean>>({});
  const [rename, edit] = useState("");
  const [menu, show] = useState("");
  const [remove, ask] = useState<Subject | null>(null);
  const [adding, add] = useState(false);
  const count = w.notes.filter((n) => n.subjectId === remove?.id).length;
  const pinned = w.notes.filter((n) => n.isPinned);
  function line(n: Note, child = false) {
    return (
      <NoteRow note={n} key={n.id}>
        <div className="nb-between" style={{ paddingLeft: child ? 26 : 10 }}>
          <button
            className="nb-name"
            aria-current={n.id === selected ? "page" : undefined}
            onClick={() => open(n.id)}
          >
            {n.icon || "▤"} {n.title || "Untitled"}
          </button>
          {!child && (
            <button
              data-add-page=""
              aria-label={"Add subpage to " + n.title}
              onClick={() => create(n.subjectId, n.id)}
            >
              ＋
            </button>
          )}
        </div>
      </NoteRow>
    );
  }
  function nameForm(s?: Subject) {
    return (
      <form
        className="nb-between"
        onSubmit={(e) => {
          e.preventDefault();
          const name = String(new FormData(e.currentTarget).get("name")).trim();
          if (!name) return;
          if (s) w.updateSubjects([{ ...s, name }]);
          else choose(w.addSubject(name));
          edit("");
          add(false);
        }}
      >
        <input
          className="nb-name"
          autoFocus
          required
          name="name"
          placeholder="Subject name"
          defaultValue={s?.name}
          maxLength={72}
          onFocus={(e) => e.target.select()}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.preventDefault();
              e.stopPropagation();
              edit("");
              add(false);
            }
          }}
        />
        <button>Save</button>
        <button
          type="button"
          aria-label="Cancel"
          onClick={() => {
            edit("");
            add(false);
          }}
        >
          ×
        </button>
      </form>
    );
  }
  async function erase(action: "move" | "delete") {
    if (remove && (await w.organize(remove, action))) {
      if (action === "delete" && remove.id === sid) choose("");
      ask(null);
    }
  }
  return (
    <aside className="nb-side" aria-label="Notes sidebar">
      <div className="nb-between">
        <button className="nb-name library-search" onClick={search}>
          <Search size={16} aria-hidden /> Search pages <kbd>⌘ K</kbd>
        </button>
        <button onClick={close} aria-label="Collapse sidebar">
          <PanelLeftClose size={17} aria-hidden />
        </button>
      </div>
      {pinned.length > 0 && (
        <>
          <h3>Favorites</h3>
          {pinned.map((n) => (
            <NoteRow key={n.id} note={n}>
              <button className="nb-name" onClick={() => open(n.id)}>
                {kitty ? "♥" : "★"} {n.title || "Untitled"}
              </button>
            </NoteRow>
          ))}
        </>
      )}
      <h3>Subjects</h3>
      {w.subjects.map((s, i) => {
        const pages = w.notes.filter((n) => n.subjectId === s.id);
        const expanded = !(fold[s.id] ?? sid !== s.id);
        function update(data: Partial<Subject>) {
          w.updateSubjects([{ ...s, ...data }]);
        }
        return (
          <div key={s.id}>
            {rename === s.id ? (
              nameForm(s)
            ) : (
              <div className="nb-between" data-current={sid === s.id}>
                <button
                  aria-label={"Expand " + s.name}
                  aria-expanded={expanded}
                  onClick={() => setFold({ ...fold, [s.id]: expanded })}
                >
                  {expanded ? "▾" : "▸"}
                </button>
                <button
                  className="nb-name"
                  title={s.name}
                  onDoubleClick={() => edit(s.id)}
                  onClick={() => {
                    setFold({ ...fold, [s.id]: false });
                    choose(s.id);
                  }}
                >
                  <i style={{ background: s.color }} /> {s.icon} {s.name}
                </button>
                <button
                  aria-label={"New Page in " + s.name}
                  title="+ New Page"
                  onClick={() => {
                    setFold({ ...fold, [s.id]: false });
                    create(s.id);
                  }}
                >
                  ＋
                </button>
                <button
                  aria-label={"Manage " + s.name}
                  aria-expanded={menu === s.id}
                  onClick={() => show(menu === s.id ? "" : s.id)}
                >
                  •••
                </button>
              </div>
            )}
            {menu === s.id && (
              <div className="nb-submenu">
                <div className="nb-between">
                  <button
                    onClick={() => {
                      edit(s.id);
                      show("");
                    }}
                  >
                    Rename
                  </button>
                  <button
                    disabled={!i}
                    aria-label="Move subject up"
                    onClick={() => w.reorder(s, -1)}
                  >
                    ↑
                  </button>
                  <button
                    disabled={i === w.subjects.length - 1}
                    aria-label="Move subject down"
                    onClick={() => w.reorder(s, 1)}
                  >
                    ↓
                  </button>
                  <button onClick={() => ask(s)}>Delete</button>
                </div>
                <div className="nb-between">
                  <input
                    className="nb-icon"
                    aria-label="Subject emoji"
                    defaultValue={s.icon}
                    maxLength={12}
                    onBlur={(e) => {
                      if (e.target.value !== s.icon)
                        update({ icon: e.target.value });
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") e.currentTarget.blur();
                    }}
                  />
                  {colors.slice(0, 5).map((c) => (
                    <button
                      key={c}
                      aria-label={"Choose " + c}
                      aria-pressed={s.color === c}
                      onClick={() => update({ color: c })}
                    >
                      <i style={{ background: c }} />
                    </button>
                  ))}
                </div>
              </div>
            )}
            {expanded && (
              <>
                {pages
                  .filter(
                    (n) =>
                      !n.parentId || !pages.some((p) => p.id === n.parentId),
                  )
                  .map((n) => (
                    <div key={n.id}>
                      {line(n)}
                      {pages
                        .filter((p) => p.parentId === n.id)
                        .map((p) => line(p, true))}
                    </div>
                  ))}
                {!pages.length && (
                  <button onClick={() => create(s.id)}>+ New Page</button>
                )}
              </>
            )}
          </div>
        );
      })}
      {adding ? (
        nameForm()
      ) : (
        <button
          onClick={() => {
            edit("");
            add(true);
          }}
        >
          + New Subject
        </button>
      )}
      {remove && (
        <Modal title={"Delete " + remove.name + "?"} close={() => ask(null)}>
          <p>
            {count
              ? count +
                " pages including subpages. Pages can be recovered from Trash."
              : "This subject is empty."}
          </p>
          {count > 0 && (
            <button disabled={w.busy} onClick={() => void erase("move")}>
              Move pages to General and delete subject
            </button>
          )}
          <button
            className="nb-danger"
            disabled={w.busy}
            onClick={() => void erase("delete")}
          >
            {count ? "Delete subject and all pages" : "Delete subject"}
          </button>
          <button onClick={() => ask(null)}>Cancel</button>
          {w.error && <p role="alert">{w.error}</p>}
        </Modal>
      )}
    </aside>
  );
}
