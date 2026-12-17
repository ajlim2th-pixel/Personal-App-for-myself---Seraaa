"use client";

import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import {
  collection,
  doc,
  onSnapshot,
  runTransaction,
  setDoc,
  writeBatch,
  type DocumentData,
} from "firebase/firestore";
import {
  isWorkspaceOwner,
  getOwnerFirestore,
  getWorkspaceUid,
} from "@/lib/firebase";
import {
  block,
  bytes,
  colors,
  counted,
  legacySubject,
  pack,
  starters,
  uid,
  type Note,
  type Subject,
} from "@/types/notes";

function refs() {
  const db = getOwnerFirestore(),
    user = doc(db, "users", getWorkspaceUid());
  return {
    db,
    subjects: collection(user, "noteSubjects"),
    notes: collection(user, "notes"),
    marker: doc(user, "preferences", "notesInitialized"),
  };
}
function subject(name: string, order: number, id = uid()): Subject {
  const now = Date.now();
  return {
    id,
    name,
    order,
    color: colors[order % colors.length],
    icon: "📚",
    createdAt: now,
    updatedAt: now,
  };
}
async function initialize(empty: boolean) {
  const { db, subjects, marker } = refs();
  await runTransaction(db, async (tx) => {
    if ((await tx.get(marker)).exists()) return;
    if (empty)
      (isWorkspaceOwner() ? starters : ["General"]).forEach((name, i) => {
        const s = subject(name, i, "start-" + i);
        tx.set(doc(subjects, s.id), s);
      });
    tx.set(marker, { done: true });
  });
}
function decode(id: string, r: DocumentData, subjects: Subject[]): Note {
  const time = r.updatedAt ?? r.updated ?? 0;
  const blocks: Note["blocks"] = r.blocks?.length
    ? r.blocks
    : [
        {
          id: "legacy-" + id,
          type: "paragraph",
          indent: 0,
          text: r.body || "",
        },
      ];
  return counted({
    id,
    blocks,
    subjectId:
      r.subjectId ?? legacySubject(r.subject || "", subjects)?.id ?? "",
    title: r.title || "",
    icon: r.icon || "",
    parentId: r.parentId ?? null,
    isPinned: r.isPinned ?? r.pinned ?? false,
    createdAt: r.createdAt ?? time,
    updatedAt: time,
    wordCount: 0,
    ...(r.rich ? { rich: r.rich, words: r.words ?? r.wordCount ?? 0 } : {}),
    ...(r.paper ? { paper: r.paper } : {}),
    file: r.file ?? null,
    link: r.link || "",
  });
}
export function useNotes() {
  const account = getWorkspaceUid();
  const prefix = "emerald.notes.1:" + account + ":";
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [raw, setRaw] = useState<Record<string, DocumentData>>({});
  const [online, setOnline] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [seeded, setSeeded] = useState(false);
  const [error, warn] = useState("");
  const [busy, lock] = useState(false);
  const [version, render] = useReducer((v: number) => v + 1, 0);
  const pending = useRef(new Map<string, Note>());
  const sent = useRef(new Map<string, Note>());
  const timers = useRef(new Map<string, number>());
  const labels = useRef(new Map<string, string>());
  const restoring = useRef(true);
  const rows = useMemo(
    () => Object.entries(raw).map(([id, r]) => decode(id, r, subjects)),
    [raw, subjects],
  );
  const notes = useMemo(() => {
    const m = new Map(rows.map((n) => [n.id, n]));
    pending.current.forEach((n) => m.set(n.id, n));
    return Array.from(m.values()).sort((a, b) => b.updatedAt - a.updatedAt);
  }, [rows, version]);

  function flush(id?: string) {
    if (restoring.current) return;
    const queue = pending.current;
    if (!id) {
      for (const k of queue.keys()) flush(k);
      return;
    }
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    const n = queue.get(id);
    if (!n || sent.current.get(id) === n) return;
    const packed = pack(n, labels.current.get(n.subjectId) || "General");
    if (bytes(packed) > 980 * 1024) {
      warn(
        "Page too large to sync. Export or split it. Your draft is still open.",
      );
      return;
    }
    try {
      if (account !== getWorkspaceUid()) return;
      const target = doc(refs().notes, id);
      sent.current.set(id, n);
      void setDoc(target, packed, { merge: true })
        .then(() => {
          if (queue.get(id) !== n) return;
          queue.delete(id);
          try {
            const key = prefix + id;
            if (localStorage.getItem(key) === JSON.stringify(n))
              localStorage.removeItem(key);
          } catch {
            warn("Saved online. Browser storage is unavailable.");
          }
          render();
        })
        .catch(() => {
          if (queue.get(id) === n)
            warn("Save failed. Check your connection and use Save to retry.");
        })
        .finally(() => {
          if (sent.current.get(id) === n) sent.current.delete(id);
        });
    } catch {
      sent.current.delete(id);
      warn("Sign in again to sync your draft.");
    }
  }
  function change(note: Note, immediate = false) {
    const n = counted({
      ...note,
      updatedAt: Math.max(Date.now(), note.updatedAt + 1),
    });
    pending.current.set(n.id, n);
    try {
      localStorage.setItem(prefix + n.id, JSON.stringify(n));
    } catch {
      warn(
        "Browser storage is full or blocked. Keep this page open until saved.",
      );
    }
    render();
    clearTimeout(timers.current.get(n.id));
    if (immediate) flush(n.id);
    else
      timers.current.set(
        n.id,
        window.setTimeout(() => flush(n.id), 1200),
      );
  }
  useEffect(() => {
    const r = refs();
    let live = true,
      started = false;
    restoring.current = true;
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key?.startsWith(prefix)) continue;
        try {
          const n = JSON.parse(localStorage.getItem(key) || "null") as Note;
          if (n && prefix + n.id === key && Array.isArray(n.blocks))
            pending.current.set(n.id, n);
        } catch {
          warn("A local note draft could not be read.");
        }
      }
    } catch {
      warn("Local draft storage is unavailable.");
    }
    render();
    function fail(e: Error) {
      if (live) warn(e.message);
    }
    const offS = onSnapshot(
      r.subjects,
      { includeMetadataChanges: true },
      (snap) => {
        if (!live) return;
        const ss = snap.docs
          .map((d) => ({ ...d.data(), id: d.id }) as Subject)
          .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
        labels.current = new Map(ss.map((s) => [s.id, s.name]));
        setSubjects(ss);
        if (ss.length) setSeeded(true);
        if (
          started ||
          snap.metadata.fromCache ||
          snap.metadata.hasPendingWrites
        )
          return;
        started = true;
        initialize(snap.empty)
          .then(() => {
            if (live) setSeeded(true);
          })
          .catch((e) => {
            started = false;
            fail(e);
          });
      },
      fail,
    );
    const offN = onSnapshot(
      r.notes,
      (snap) => {
        if (!live) return;
        const data = Object.fromEntries(snap.docs.map((d) => [d.id, d.data()]));
        if (restoring.current) {
          restoring.current = false;
          for (const [id, n] of Array.from(pending.current)) {
            const remote = data[id];
            if (remote && remote.updatedAt > n.updatedAt) {
              const recovered = {
                ...n,
                id: uid(),
                title: (n.title || "Untitled") + " (recovered)",
                parentId: null,
              };
              try {
                localStorage.setItem(
                  prefix + recovered.id,
                  JSON.stringify(recovered),
                );
                localStorage.removeItem(prefix + id);
                pending.current.delete(id);
                pending.current.set(recovered.id, recovered);
              } catch {
                pending.current.delete(id);
                warn(
                  "Could not restore an older draft. Free browser storage and reload.",
                );
              }
            }
          }
        }
        setRaw(data);
        setLoaded(true);
      },
      fail,
    );
    const save = () => {
      if (!restoring.current) flush();
    };
    const network = () => {
      setOnline(navigator.onLine);
      if (navigator.onLine) save();
    };
    setOnline(navigator.onLine);
    window.addEventListener("online", network);
    window.addEventListener("offline", network);
    document.addEventListener("visibilitychange", save);
    window.addEventListener("pagehide", save);
    return () => {
      live = false;
      offN();
      offS();
      document.removeEventListener("visibilitychange", save);
      window.removeEventListener("pagehide", save);
      window.removeEventListener("online", network);
      window.removeEventListener("offline", network);
      save();
    };
  }, [prefix]);
  useEffect(() => {
    if (loaded && seeded) flush();
  }, [loaded, seeded]);

  function create(sid: string, parentId: string | null = null, copy?: Note) {
    flush();
    const now = Date.now();
    const n: Note = {
      id: uid(),
      subjectId: sid,
      parentId,
      title: "",
      icon: "",
      blocks: [block()],
      isPinned: false,
      createdAt: now,
      updatedAt: now,
      wordCount: 0,
    };
    if (copy)
      Object.assign(n, {
        title: (copy.title || "Untitled") + " (copy)",
        icon: copy.icon,
        blocks: copy.blocks.map((b) => ({ ...b, id: uid() })),
        ...(copy.rich ? { rich: copy.rich, words: copy.wordCount } : {}),
        ...(copy.paper ? { paper: copy.paper } : {}),
        file: copy.file ?? null,
        link: copy.link || "",
      });
    change(n, true);
    return n.id;
  }
  function updateSubjects(list: Subject[]) {
    const r = refs(),
      batch = writeBatch(r.db);
    for (const s of list)
      batch.set(doc(r.subjects, s.id), { ...s, updatedAt: Date.now() });
    void batch.commit().catch((e) => warn(e.message));
  }
  function addSubject(name: string) {
    const s = subject(name, (subjects.at(-1)?.order ?? -1) + 1);
    labels.current.set(s.id, s.name);
    updateSubjects([s]);
    return s.id;
  }
  function reorder(s: Subject, d: number) {
    const i = subjects.indexOf(s),
      other = subjects[i + d];
    if (!other) return;
    const next = subjects.slice();
    next[i] = other;
    next[i + d] = s;
    updateSubjects(
      next
        .map((v, order) => ({ ...v, order }))
        .filter((v) => subjects.find((x) => x.id === v.id)?.order !== v.order),
    );
  }
  async function organize(
    target: Note | Subject,
    action: "move" | "delete",
    to?: string,
  ) {
    if (busy) return false;
    if (!navigator.onLine || pending.current.size) {
      flush();
      warn("Wait until online and all drafts have saved, then try again.");
      return false;
    }
    const page = "blocks" in target;
    const group = notes.filter((n) =>
      page
        ? n.id === target.id || n.parentId === target.id
        : n.subjectId === target.id,
    );
    if (group.length > 450) {
      warn("Move pages in smaller groups first.");
      return false;
    }
    const r = refs(),
      batch = writeBatch(r.db);
    let dest = subjects.find((s) => s.id === to);
    if (!page) {
      batch.delete(doc(r.subjects, target.id));
      if (action === "move" && group.length) {
        dest = subjects.find(
          (s) => s.id !== target.id && s.name.toLowerCase() === "general",
        );
        if (!dest) {
          dest = subject("General", (subjects.at(-1)?.order ?? -1) + 1);
          batch.set(doc(r.subjects, dest.id), dest);
        }
      }
    }
    for (const n of group) {
      const ref = doc(r.notes, n.id);
      if (action === "delete") {
        if (!page || n.id === target.id) batch.delete(ref);
        else batch.update(ref, { parentId: null, updatedAt: Date.now() });
      } else if (dest) {
        batch.update(ref, {
          subjectId: dest.id,
          subject: dest.name,
          parentId: page && n.id === target.id ? null : n.parentId,
          updatedAt: Date.now(),
        });
      } else return false;
    }
    lock(true);
    try {
      await batch.commit();
      return true;
    } catch {
      warn("Could not finish that change. Check your connection.");
      return false;
    } finally {
      lock(false);
    }
  }
  return {
    subjects,
    notes,
    online,
    ready: loaded && seeded,
    error,
    warn,
    busy,
    change,
    flush,
    create,
    updateSubjects,
    addSubject,
    reorder,
    organize,
    dirty: (id: string) => pending.current.has(id),
  };
}
export type Workspace = ReturnType<typeof useNotes>;
