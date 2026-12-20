"use client";

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type PointerEvent,
} from "react";
import { Ellipsis, Pin, PinOff, Trash2 } from "lucide-react";
import type { Note } from "@/types/notes";

export const RowActions = createContext<{
  busy: boolean;
  menu: (note: Note) => void;
  remove: (note: Note) => void;
  pin: (note: Note) => void;
} | null>(null);

type Side = "pin" | "delete" | null;
type Drag = {
  id: number;
  x: number;
  y: number;
  horizontal: boolean;
  action: Side;
};
const width = 88;

export default function NoteRow({
  note,
  children,
  selecting = false,
}: {
  note: Note;
  children: ReactNode;
  selecting?: boolean;
}) {
  const actions = useContext(RowActions)!;
  const root = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const touch = useRef<AbortController | null>(null);
  const hold = useRef<number | undefined>(undefined);
  const blockClick = useRef(false);
  const [revealed, reveal] = useState<Side>(null);
  const title = note.title || "Untitled";
  const pinLabel = note.isPinned ? "Unpin" : "Pin";
  const offset =
    revealed === "pin" ? width : revealed === "delete" ? -width : 0;

  function resetDrag() {
    clearTimeout(hold.current);
    drag.current = null;
    root.current?.style.removeProperty("--drag");
    root.current?.removeAttribute("data-dragging");
  }
  useEffect(() => {
    if (selecting || actions.busy) reveal(null);
    return resetDrag;
  }, [selecting, actions.busy, note.id]);

  useEffect(() => {
    if (!revealed) return;
    function outside(e: Event) {
      if (!root.current?.contains(e.target as Node)) reveal(null);
    }
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        reveal(null);
        root.current
          ?.querySelector<HTMLButtonElement>(".note-face button")
          ?.focus();
      }
    }
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("focusin", outside, true);
    document.addEventListener("keydown", escape, true);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("focusin", outside, true);
      document.removeEventListener("keydown", escape, true);
    };
  }, [revealed]);

  function apply(side: NonNullable<Side>) {
    if (actions.busy || side !== revealed) return;
    reveal(null);
    if (side === "pin") actions.pin(note);
    else actions.remove(note);
  }

  function finish(e: PointerEvent<HTMLDivElement>) {
    const start = drag.current;
    if (!start || start.id !== e.pointerId) return;
    resetDrag();
    const dx = e.clientX - start.x;
    if (!start.horizontal) {
      // Accept a separate tap even if the browser suppresses clicks after a fling.
      if (
        start.action &&
        Math.hypot(dx, e.clientY - start.y) < 9 &&
        (e.target as Element).closest(".note-" + start.action)
      ) {
        blockClick.current = true;
        apply(start.action);
      }
      return;
    }
    // Reversing an open swipe only closes it, never arms the opposite side.
    if (revealed) {
      if ((revealed === "pin" ? -dx : dx) > 24) reveal(null);
    } else reveal(dx < -34 ? "delete" : dx > 34 ? "pin" : null);
  }

  return (
    <div
      className="note-row"
      ref={root}
      data-open={revealed || "closed"}
      style={
        {
          "--action-width": width + "px",
          "--rest": offset + "px",
        } as React.CSSProperties
      }
      onPointerDown={(e) => {
        if (!e.isPrimary) {
          resetDrag();
          return;
        }
        blockClick.current = false;
        if (selecting || actions.busy || e.pointerType === "mouse") return;
        const target = e.target as Element;
        if (e.pointerType === "touch") {
          // A pin can instantly reorder the list under the finger. Cancel the
          // compatibility click at its source, before it reaches another row.
          touch.current?.abort();
          touch.current = new AbortController();
          target.addEventListener(
            "touchend",
            (event) => {
              if (blockClick.current && event.cancelable)
                event.preventDefault();
            },
            { passive: false, once: true, signal: touch.current.signal },
          );
        }
        drag.current = {
          id: e.pointerId,
          x: e.clientX,
          y: e.clientY,
          horizontal: false,
          action:
            revealed && target.closest(".note-" + revealed) ? revealed : null,
        };
        if (!revealed && !target.closest(".note-options, [data-add-page]")) {
          hold.current = window.setTimeout(() => {
            resetDrag();
            blockClick.current = true;
            actions.menu(note);
          }, 500);
        }
      }}
      onContextMenu={(e) => {
        if (
          selecting ||
          actions.busy ||
          !(e.target as Element).closest(".note-face")
        )
          return;
        e.preventDefault();
        resetDrag();
        reveal(null);
        blockClick.current = true;
        actions.menu(note);
      }}
      onPointerMove={(e) => {
        const start = drag.current;
        if (!start || start.id !== e.pointerId) return;
        const dx = e.clientX - start.x,
          dy = e.clientY - start.y;
        if (!start.horizontal) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) < 9) return;
          clearTimeout(hold.current);
          if (Math.abs(dx) < Math.abs(dy) * 1.35) {
            resetDrag();
            return;
          }
          start.horizontal = true;
          blockClick.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          e.currentTarget.dataset.dragging = "true";
        }
        const next = Math.min(
          revealed === "delete" ? 0 : width,
          Math.max(revealed === "pin" ? 0 : -width, dx + offset),
        );
        e.currentTarget.style.setProperty("--drag", next + "px");
      }}
      onPointerUp={finish}
      onPointerCancel={() => {
        touch.current?.abort();
        resetDrag();
      }}
      onLostPointerCapture={(e) => {
        if (e.target === e.currentTarget) resetDrag();
      }}
      onClickCapture={(e) => {
        if (blockClick.current && e.detail !== 0) {
          e.preventDefault();
          e.stopPropagation();
        } else if (revealed && (e.target as Element).closest(".note-face")) {
          e.preventDefault();
          e.stopPropagation();
          reveal(null);
        }
      }}
    >
      <div className="note-track">
        <div className="note-face">
          {children}
          {!selecting && (
            <button
              type="button"
              className="note-options"
              aria-label={"Actions for " + title}
              aria-haspopup="dialog"
              disabled={actions.busy}
              onClick={() => actions.menu(note)}
            >
              <Ellipsis size={19} aria-hidden="true" />
            </button>
          )}
        </div>
        {!selecting && (
          <>
            <button
              type="button"
              className="note-pin"
              aria-label={pinLabel + " " + title}
              disabled={actions.busy || revealed !== "pin"}
              aria-hidden={revealed !== "pin"}
              onClick={() => apply("pin")}
            >
              {note.isPinned ? <PinOff size={16} /> : <Pin size={16} />}
              {pinLabel}
            </button>
            <button
              type="button"
              className="note-delete"
              aria-label={"Delete " + title}
              disabled={actions.busy || revealed !== "delete"}
              aria-hidden={revealed !== "delete"}
              onClick={() => apply("delete")}
            >
              <Trash2 size={16} aria-hidden="true" />
              Delete
            </button>
          </>
        )}
      </div>
    </div>
  );
}
