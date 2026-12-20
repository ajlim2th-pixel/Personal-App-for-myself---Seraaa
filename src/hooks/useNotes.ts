"use client";

import { saveDraft, loadDrafts } from "@/lib/noteDrafts";
import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import {
  query,
  orderBy,
  limit,
  getCountFromServer,
  getPersistentCacheIndexManager,
  collection,
  doc,
  onSnapshot,
  runTransaction,
  getDocs,
  getDoc,
  setDoc,
  deleteDoc,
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
    trash: collection(user, "noteTrash"),
    index: collection(user, "noteIndex"),
    indexed: doc(user, "preferences", "noteIndexReady"),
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
function summary(n: Note) {
  return {
    id: n.id,
    title: n.title,
    icon: n.icon,
    subjectId: n.subjectId,
    updatedAt: n.updatedAt,
    isPinned: n.isPinned,
    wordCount: n.wordCount,
  };
}
import { revision, saveDecision, retryDelay, newerDraft } from "@/lib/noteSync";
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
    revision: revision(r),
    schemaVersion: r.schemaVersion ?? 1,
    tags: r.tags ?? [],
    sources: r.sources ?? [],
    conflictOf: r.conflictOf || "",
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
export function useNotes(compact = false, idle = false) {
  const account = getWorkspaceUid();
  const storage = () =>
    sessionStorage.getItem("shared") === "yes" ? sessionStorage : localStorage;
  const prefix = "emerald.notes.1:" + account + ":";
  const shared = sessionStorage.getItem("shared") === "yes";
  const [undo, offer] = useState<null | {
    notes: Note[];
    subject?: Subject;
    deletionId: string;
    lifted: { id: string; revision: string; parentId: string }[];
  }>(null);
  useEffect(() => {
    if (!undo) return;
    const timer = window.setTimeout(() => offer(null), 10000);
    return () => window.clearTimeout(timer);
  }, [undo]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [raw, setRaw] = useState<Record<string, DocumentData>>({});
  const [online, setOnline] = useState(true);
  const [total, count] = useState<number | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [seeded, setSeeded] = useState(false);
  const [error, warn] = useState("");
  const [busy, lock] = useState(false);
  const [version, render] = useReducer((v: number) => v + 1, 0);
  const pending = useRef(new Map<string, Note>());
  const [failures, errors] = useState<Record<string, string>>({});
  const [cached, cache] = useState(true);
  const [lastSync, synced] = useState(0);
  const blanks = useRef(new Map<string, Note>());
  const sent = useRef(new Map<string, Note>());
  const timers = useRef(new Map<string, number>());
  const labels = useRef(new Map<string, string>());
  const restoring = useRef(true);
  const mounted = useRef(false);
  const attempts = useRef(new Map<string, number>());
  const [persistent, setPersistent] = useState(false);
  const [unsafe, setUnsafe] = useState<Record<string, boolean>>({});
  const [recoveredId, recovered] = useState("");

  // Keep the synchronous copy for abrupt tab closes. A successful IndexedDB
  // write is also sufficient when browser storage hits its smaller quota.
  function buffer(n: Note) {
    const key = prefix + n.id;
    const mark = (failed: boolean) => {
      if (pending.current.get(n.id)?.operation !== n.operation) return;
      setUnsafe((old) =>
        !!old[n.id] === failed ? old : { ...old, [n.id]: failed },
      );
    };
    let saved = false;
    try {
      storage().setItem(key, JSON.stringify(n));
      saved = true;
    } catch {
      /* Fall through to IndexedDB on personal devices. */
    }
    mark(!saved);
    if (!shared)
      void saveDraft(key, n)
        .then(() => mark(false))
        .catch(() => mark(!saved));
  }
  const rows = useMemo(
    () => Object.entries(raw).map(([id, r]) => decode(id, r, subjects)),
    [raw, subjects],
  );
  const notes = useMemo(() => {
    const m = new Map(
      rows
        .filter((n) => compact || !raw[n.id]?.indexOnly)
        .map((n) => [n.id, n]),
    );
    blanks.current.forEach((n) => m.set(n.id, n));
    pending.current.forEach((n) => m.set(n.id, n));
    return Array.from(m.values()).sort((a, b) => b.updatedAt - a.updatedAt);
  }, [rows, version, compact]);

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
    if (!n || sent.current.has(id) || !navigator.onLine) return;
    const fail = (msg: string) => {
      errors((old) => ({ ...old, [id]: msg }));
      // Save errors belong to this note only.
    };
    errors((old) => ({ ...old, [id]: "" }));
    const packed = pack(n, labels.current.get(n.subjectId) || "General");
    if (bytes(packed) > 980 * 1024) {
      fail(
        "Page too large to sync. Export or split it. Your draft is still open.",
      );
      return;
    }
    try {
      if (account !== getWorkspaceUid()) return;
      const r = refs(),
        target = doc(r.notes, id),
        op = n.operation || uid();
      sent.current.set(id, n);
      void runTransaction(r.db, async (tx) => {
        const current = await tx.get(target),
          before = current.data();
        const decision = saveDecision(before, n.revision, op);
        if (decision === "acknowledged") return null;
        const mismatch = decision === "recover";
        // Reopening directly into another tab can replay a draft before
        // the subjects listener has delivered its first snapshot.
        const subjectName =
          labels.current.get(n.subjectId) ||
          (n.subjectId &&
            (await tx.get(doc(r.subjects, n.subjectId))).data()?.name) ||
          before?.subject ||
          "General";
        const next = {
          ...packed,
          subject: subjectName,
          revision: op,
          operation: op,
          schemaVersion: 2,
        };
        if (mismatch) {
          const copy = {
            ...next,
            id: "conflict-" + op,
            parentId: null,
            conflictOf: id,
            title: (n.title || "Untitled") + " (recovered)",
          };
          const rescue = doc(r.notes, copy.id);
          if (!(await tx.get(rescue)).exists()) {
            tx.set(rescue, copy);
            tx.set(doc(r.index, copy.id), summary(copy));
          }
          return copy;
        }
        const checkpoint =
          before && Date.now() - (before.checkpoint || 0) > 300000;
        const slot = checkpoint
          ? ((before.slot ?? -1) + 1) % 8
          : (before?.slot ?? -1);
        if (checkpoint)
          tx.set(doc(target, "revisions", "auto-" + slot), before);
        tx.set(target, {
          ...next,
          slot,
          checkpoint: checkpoint ? Date.now() : before?.checkpoint || 0,
        });
        tx.set(doc(r.index, id), summary(next));
        return null;
      })
        .then((copy) => {
          attempts.current.delete(id);
          synced(Date.now());
          const newer = queue.get(id);
          if (copy) recovered(copy.id);
          if (newer !== n) {
            if (newer && !copy) {
              const updated = { ...newer, revision: op };
              queue.set(id, updated);
              buffer(updated);
            }
            return;
          }
          queue.delete(id);
          if (!shared) void saveDraft(prefix + id, n, true).catch(() => {});
          // A listener may already have received a later edit from another client.
          setRaw((old) => {
            if (copy) return old[copy.id] ? old : { ...old, [copy.id]: copy };
            if (old[id] && revision(old[id]) !== n.revision) return old;
            return { ...old, [id]: { ...packed, revision: op } };
          });
          try {
            const key = prefix + id;
            if (storage().getItem(key) === JSON.stringify(n))
              storage().removeItem(key);
          } catch {
            warn("Saved online. Browser storage unavailable.");
          }
          render();
        })
        .catch((error: unknown) => {
          if (!mounted.current || queue.get(id) !== n) return;
          const attempt = attempts.current.get(id) || 0;
          const delay = retryDelay(
            String((error as { code?: string })?.code || "unknown"),
            attempt,
          );
          if (delay === null) {
            fail(
              "Sync failed. Check your access, then retry or download a copy.",
            );
            return;
          }
          attempts.current.set(id, attempt + 1);
          fail("Waiting for a connection. Sync will retry automatically.");
          if (navigator.onLine)
            timers.current.set(
              id,
              window.setTimeout(() => flush(id), delay),
            );
        })
        .finally(() => {
          sent.current.delete(id);
          if (
            mounted.current &&
            queue.has(id) &&
            queue.get(id) !== n &&
            !timers.current.has(id)
          )
            flush(id);
        });
    } catch {
      sent.current.delete(id);
      warn("Sign in again to sync your draft.");
    }
  }
  function change(note: Note, immediate = false) {
    blanks.current.delete(note.id);
    const n = counted({
      ...note,
      operation: uid(),
      revision:
        pending.current.get(note.id)?.revision ?? note.revision ?? "new",
      updatedAt: Math.max(Date.now(), note.updatedAt + 1),
    });
    pending.current.set(n.id, n);
    attempts.current.delete(n.id);
    buffer(n);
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
    let live = true;
    mounted.current = true;
    restoring.current = true;
    try {
      for (let i = 0; i < storage().length; i++) {
        const key = storage().key(i);
        if (!key?.startsWith(prefix)) continue;
        try {
          const n = JSON.parse(storage().getItem(key) || "null") as Note;
          if (n && prefix + n.id === key && Array.isArray(n.blocks))
            pending.current.set(n.id, n);
        } catch {
          warn("A local note draft could not be read.");
        }
      }
    } catch {
      warn("Local draft storage is unavailable.");
    }
    async function restore() {
      if (!shared) {
        try {
          const buffered = await loadDrafts(prefix);
          if (!live) return;
          for (const n of buffered) {
            if (!n?.id || !Array.isArray(n.blocks)) continue;
            const current = pending.current.get(n.id);
            pending.current.set(n.id, newerDraft(current, n));
          }
        } catch {
          /* The synchronous buffer is still usable. */
        }
      }
      if (!live) return;
      restoring.current = false;
      render();
      flush();
    }
    void restore();
    const save = () => flush();
    function network() {
      setOnline(navigator.onLine);
      if (navigator.onLine) save();
    }
    setOnline(navigator.onLine);
    window.addEventListener("online", network);
    window.addEventListener("offline", network);
    window.addEventListener("pageshow", network);
    window.addEventListener("focus", network);
    document.addEventListener("visibilitychange", network);
    window.addEventListener("pagehide", save);
    const scheduled = timers.current;
    return () => {
      live = false;
      mounted.current = false;
      window.removeEventListener("online", network);
      window.removeEventListener("offline", network);
      window.removeEventListener("pageshow", network);
      window.removeEventListener("focus", network);
      document.removeEventListener("visibilitychange", network);
      window.removeEventListener("pagehide", save);
      scheduled.forEach((timer) => clearTimeout(timer));
      scheduled.clear();
    };
  }, [prefix, shared]);

  useEffect(() => {
    // Keep the draft queue alive across dashboard tabs without listening
    // to the whole notebook while the user is in Wallet or Planner.
    if (idle) return;
    const r = refs();
    let live = true,
      started = false;
    setLoaded(false);
    cache(true);
    count(null);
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
    let offN: () => void = () => {};
    function listen(indexOnly: boolean) {
      if (!live) return;
      offN = onSnapshot(
        indexOnly
          ? query(r.index, orderBy("updatedAt", "desc"), limit(3))
          : r.notes,
        { includeMetadataChanges: true },
        (snap) => {
          if (!live) return;
          cache(snap.metadata.fromCache);
          if (!indexOnly) count(null);
          else if (!snap.metadata.fromCache && !snap.metadata.hasPendingWrites)
            void getCountFromServer(r.index)
              .then((result) => {
                if (live) count(result.data().count);
              })
              .catch(() => {});
          if (!snap.metadata.fromCache && !snap.metadata.hasPendingWrites)
            synced(Date.now());
          setPersistent(!shared && !!getPersistentCacheIndexManager(r.db));
          setRaw(
            Object.fromEntries(
              snap.docs.map((d) => [
                d.id,
                indexOnly ? { ...d.data(), indexOnly: true } : d.data(),
              ]),
            ),
          );
          setLoaded(true);
          if (
            !indexOnly &&
            !snap.metadata.fromCache &&
            !snap.metadata.hasPendingWrites &&
            !indexing
          ) {
            indexing = true;
            void buildIndex().catch(() => {
              indexing = false;
            });
          }
        },
        fail,
      );
    }
    let indexing = false;
    async function buildIndex() {
      if ((await getDoc(r.indexed)).exists()) return;
      const docs = await getDocs(r.notes);
      if (docs.metadata.fromCache) return;
      for (const d of docs.docs) {
        if (!live) return;
        if (d.data().schemaVersion === 2) continue;
        await runTransaction(r.db, async (tx) => {
          const latest = await tx.get(d.ref);
          if (latest.exists())
            tx.set(
              doc(r.index, d.id),
              summary(decode(d.id, latest.data(), [])),
            );
        });
      }
      if (live) await setDoc(r.indexed, { done: true });
    }
    if (compact && navigator.onLine)
      void getDoc(r.indexed)
        .then((s) => listen(s.exists()))
        .catch(() => listen(false));
    else listen(false);
    return () => {
      live = false;
      offN();
      offS();
    };
  }, [prefix, compact, idle, shared]);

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
        title: (copy.title || "Untitled") + (copy.id ? " (copy)" : ""),
        icon: copy.icon,
        blocks: copy.blocks.map((b) => ({ ...b, id: uid() })),
        ...(copy.rich ? { rich: copy.rich, words: copy.wordCount } : {}),
        ...(copy.paper ? { paper: copy.paper } : {}),
        file: copy.file ?? null,
        link: copy.link || "",
      });
    n.revision = "new";
    if (copy) {
      n.tags = copy.tags || [];
      n.sources = copy.sources || [];
      change(n, true);
    } else {
      blanks.current.set(n.id, n);
      render();
    }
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
    input: Note | Subject | Note[],
    action: "move" | "delete",
    to?: string,
  ) {
    if (busy) return false;
    if (!navigator.onLine || pending.current.size) {
      flush();
      warn("Wait until online and all drafts have saved, then try again.");
      return false;
    }
    const target = Array.isArray(input) ? input[0] : input;
    if (!target) return false;
    const page = "blocks" in target;
    const selected = new Set(
      Array.isArray(input) ? input.map((n) => n.id) : [target.id],
    );
    if (Array.isArray(input) && input.some((n) => blanks.current.has(n.id))) {
      warn("Save blank pages before organizing them.");
      return false;
    }
    if (page && blanks.current.has(target.id)) {
      if (action === "move" && to)
        blanks.current.set(target.id, {
          ...target,
          subjectId: to,
          parentId: null,
        });
      else blanks.current.delete(target.id);
      render();
      return true;
    }
    const group = notes
      .filter((n) => !blanks.current.has(n.id))
      .filter((n) =>
        page
          ? selected.has(n.id) || (!!n.parentId && selected.has(n.parentId))
          : n.subjectId === target.id,
      );
    if (
      page &&
      group.filter((n) => selected.has(n.id)).length !== selected.size
    ) {
      warn("A selected page is no longer available. Check the selection.");
      return false;
    }
    if (group.length > 160) {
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
    if (page && action === "move" && !dest) return false;
    // A subject move can also create General and remove the old subject.
    if (!page && action === "move" && dest) {
      for (const n of group) {
        const updatedAt = Date.now();
        batch.set(doc(r.index, n.id), {
          ...summary(n),
          subjectId: dest.id,
          updatedAt,
        });
        batch.update(doc(r.notes, n.id), {
          revision: uid(),
          subjectId: dest.id,
          subject: dest.name,
          updatedAt,
          updated: updatedAt,
        });
      }
    }
    lock(true);
    try {
      // Recheck live revisions atomically for destructive operations.
      if (page || action === "delete") {
        const deletionId = uid();
        const lifted =
          page && action === "delete"
            ? group
                .filter((n) => !selected.has(n.id))
                .map((n) => ({
                  id: n.id,
                  revision: uid(),
                  parentId: n.parentId!,
                }))
            : [];
        await runTransaction(r.db, async (tx) => {
          const live = await Promise.all(
            group.map((n) => tx.get(doc(r.notes, n.id))),
          );
          if (
            live.some(
              (snap, i) =>
                !snap.exists() || revision(snap.data()!) !== group[i].revision,
            )
          )
            throw Error("Changed");
          if (action === "move" && dest) {
            const folder = await tx.get(doc(r.subjects, dest.id));
            if (!folder.exists()) throw Error("Changed");
            const subjectId = folder.id,
              updatedAt = Date.now();
            group.forEach((n, i) => {
              if (n.subjectId === subjectId) return;
              tx.update(live[i].ref, {
                subjectId,
                subject: folder.data().name,
                updatedAt,
                updated: updatedAt,
                revision: uid(),
                parentId:
                  n.parentId && selected.has(n.parentId) ? n.parentId : null,
              });
              tx.set(doc(r.index, n.id), {
                ...summary(n),
                subjectId,
                updatedAt,
              });
            });
            return;
          }
          if (!page) tx.delete(doc(r.subjects, target.id));
          group.forEach((n, i) => {
            if (page && !selected.has(n.id)) {
              tx.update(live[i].ref, {
                parentId: null,
                revision: lifted.find((child) => child.id === n.id)!.revision,
              });
              return;
            }
            tx.set(doc(r.trash, n.id), {
              ...n,
              deletionId,
              deletedAt: Date.now(),
            });
            tx.delete(live[i].ref);
            tx.delete(doc(r.index, n.id));
          });
        });
        if (action === "delete")
          offer({
            deletionId,
            lifted,
            notes: group.filter((n) => !page || selected.has(n.id)),
            ...(!page ? { subject: target } : {}),
          });
        warn("");
      } else await batch.commit();
      return true;
    } catch (e) {
      warn(
        e instanceof Error && e.message === "Changed"
          ? "A page or subject changed. Check the latest version and try again."
          : "Could not finish that change. Check your connection or try fewer pages.",
      );
      return false;
    } finally {
      lock(false);
    }
  }
  return {
    subjects,
    notes,
    online,
    shared,
    persistent,
    recoveredId,
    recovered,
    unsafe: (id: string) => pending.current.has(id) && !!unsafe[id],
    available: (id: string) =>
      pending.current.has(id)
        ? !shared && !unsafe[id]
        : persistent && !!raw[id] && !raw[id].indexOnly,
    loaded,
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
    undo: undo
      ? async () => {
          if (busy) return;
          lock(true);
          const r = refs();
          try {
            await runTransaction(r.db, async (tx) => {
              const current = await Promise.all(
                undo.notes.map((n) => tx.get(doc(r.notes, n.id))),
              );
              const trash = await Promise.all(
                undo.notes.map((n) => tx.get(doc(r.trash, n.id))),
              );
              const children = await Promise.all(
                undo.lifted.map((child) => tx.get(doc(r.notes, child.id))),
              );
              if (
                current.some((d) => d.exists()) ||
                trash.some((d) => d.data()?.deletionId !== undo.deletionId)
              )
                throw Error();
              if (undo.subject)
                tx.set(doc(r.subjects, undo.subject.id), undo.subject);
              children.forEach((snap, i) => {
                if (
                  snap.data()?.revision === undo.lifted[i].revision &&
                  !pending.current.has(snap.id)
                )
                  tx.update(snap.ref, {
                    parentId: undo.lifted[i].parentId,
                    revision: uid(),
                  });
              });
              undo.notes.forEach((n) => {
                tx.set(
                  doc(r.notes, n.id),
                  pack(
                    { ...n, revision: uid() },
                    undo.subject?.name ||
                      labels.current.get(n.subjectId) ||
                      "General",
                  ),
                );
                tx.set(doc(r.index, n.id), summary(n));
                tx.delete(doc(r.trash, n.id));
              });
            });
            offer(null);
            warn("");
          } catch {
            warn("Undo unavailable. Check Trash.");
          } finally {
            lock(false);
          }
        }
      : null,
    total,
    cached,
    lastSync,
    failures,
    pending: pending.current.size,
    blank: (id: string) => blanks.current.has(id),
    discardBlank(id: string) {
      if (blanks.current.delete(id)) render();
    },
    async history(id?: string) {
      const r = refs();
      const result = await getDocs(
        id ? collection(doc(r.notes, id), "revisions") : r.trash,
      );
      return result.docs
        .map((d) => ({
          key: d.id,
          n: decode(id || d.id, d.data(), subjects),
          label: d.data().milestone || "",
          time: d.data().deletedAt || d.data().updatedAt,
        }))
        .sort((a, b) => b.time - a.time);
    },
    async checkpoint(n: Note, label: string) {
      await setDoc(doc(refs().notes, n.id, "revisions", uid()), {
        ...n,
        milestone: label,
      });
    },
    async purge(id: string) {
      await deleteDoc(doc(refs().trash, id));
    },
    dirty: (id: string) => pending.current.has(id),
  };
}
export type Workspace = ReturnType<typeof useNotes>;
