"use client";

import { useEffect, useMemo, useState } from "react";
import {
  addDoc,
  collection,
  deleteDoc,
  deleteField,
  doc,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  updateDoc,
  type DocumentData,
} from "firebase/firestore";
import {
  getOwnerFirestore,
  getWorkspaceUid,
  ownerCollection,
} from "@/lib/firebase";
import { schoolDate, schoolInstant, type ClassSlot } from "@/data/schedule";

export type ItemKind = "output" | "activity";
export type Status = "" | "Ongoing" | "Done";
export const activityTypes = [
  "Important",
  "School / Lab",
  "Personal",
  "Reminder",
] as const;
export type ActivityType = (typeof activityTypes)[number];
export type Lead = 0 | 60 | 2880;
type Source = "activities" | "reminders" | "outputs";

export interface PlannerFields {
  title: string;
  subject: string;
  when: string;
  notes: string;
}

export interface ActivityFields extends PlannerFields {
  category: ActivityType;
  end: string;
  link: string;
  lead: Lead;
}

export interface PlannerItem extends ActivityFields {
  id: string;
  kind: ItemKind;
  source: Source;
  status: Status;
  submission?: Record<string, string>;
  completedOn?: string;
}

export function itemKey(item: PlannerItem) {
  return `${item.source}/${item.id}`;
}

export function itemTime(item: Pick<PlannerFields, "when">) {
  const [date, time] = item.when.split("T");
  return schoolInstant(date, time);
}

export function errorText(error: unknown) {
  return error instanceof Error
    ? error.message
    : "The request could not be completed.";
}

function records(source: Source) {
  if (source === "activities") {
    return collection(
      getOwnerFirestore(),
      "users",
      getWorkspaceUid(),
      "activities",
    );
  }
  return ownerCollection(source);
}

function weekRef() {
  return doc(ownerCollection("schedule"), "weekly");
}

const validTime = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

function validWhen(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return false;
  const [date, time] = value.split("T");
  if (!validTime.test(time)) return false;
  const ms = itemTime({ when: value });
  return Number.isFinite(ms) && schoolDate(ms) === date;
}

function normalizedDate(value: unknown): string {
  if (typeof value === "string") {
    if (validWhen(value)) return value;
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      const deadline = `${value}T23:59`;
      return validWhen(deadline) ? deadline : "";
    }
    if (!/(?:Z|[+-]\d{2}:\d{2})$/i.test(value)) return "";
    const ms = Date.parse(value);
    if (Number.isFinite(ms)) {
      return new Date(ms + 8 * 3600000).toISOString().slice(0, 16);
    }
  }

  if (
    value &&
    typeof value === "object" &&
    "toDate" in value &&
    typeof value.toDate === "function"
  ) {
    const date = value.toDate();
    if (date instanceof Date && Number.isFinite(date.getTime())) {
      return new Date(date.getTime() + 8 * 3600000).toISOString().slice(0, 16);
    }
  }
  return "";
}

export function safeLink(value: string) {
  if (!value.trim()) return "";
  try {
    const url = new URL(value.trim());
    return ["https:", "http:"].includes(url.protocol) ? url.href : "";
  } catch {
    return "";
  }
}

function decode(id: string, source: Source, data: DocumentData): PlannerItem {
  const kind = source === "outputs" ? "output" : "activity";
  const when =
    (kind === "output" ? normalizedDate(data.dueDate) : "") ||
    normalizedDate(data.when);

  if (!when || typeof data.title !== "string") {
    throw new Error(`Check the title and date on ${source}/${id}.`);
  }

  return {
    id,
    kind,
    source,
    when,
    submission: data.submission,
    completedOn: normalizedDate(data.completedAt).slice(0, 10),
    title: data.title,
    subject: typeof data.subject === "string" ? data.subject : "Personal",
    notes: typeof data.notes === "string" ? data.notes : "",
    status:
      data.status === "Done" || data.status === "Ongoing" ? data.status : "",
    category: activityTypes.includes(data.category)
      ? data.category
      : "Personal",
    end:
      typeof data.end === "string" && validTime.test(data.end) ? data.end : "",
    link: typeof data.link === "string" ? safeLink(data.link) : "",
    lead: data.lead === 0 || data.lead === 60 ? data.lead : 2880,
  };
}

function cleanFields(fields: PlannerFields): PlannerFields {
  const title = fields.title.trim();
  const notes = fields.notes.trim();
  if (!title || title.length > 120)
    throw new Error("Use a title of 1–120 characters.");
  if (!validWhen(fields.when))
    throw new Error("Choose a valid Manila date and time.");
  if (notes.length > 1500)
    throw new Error("Keep the note within 1,500 characters.");
  return {
    title,
    notes,
    when: fields.when,
    subject: fields.subject.trim() || "Personal",
  };
}

export async function saveActivity(
  fields: ActivityFields,
  original?: PlannerItem,
) {
  const base = cleanFields(fields);
  if (!validTime.test(fields.end)) throw new Error("Choose an end time.");
  if (fields.end === base.when.slice(11))
    throw new Error("Choose two different times.");
  if (!activityTypes.includes(fields.category))
    throw new Error("Choose an activity type.");
  if (![0, 60, 2880].includes(fields.lead))
    throw new Error("Choose a reminder time.");

  const link = safeLink(fields.link);
  if (fields.link.trim() && !link)
    throw new Error("Enter a full https:// or http:// link.");

  const data = {
    ...base,
    category: fields.category,
    end: fields.end,
    link,
    lead: fields.lead,
  };

  if (!original) {
    await addDoc(records("activities"), { ...data, status: "" });
    return;
  }

  if (original.kind !== "activity") throw new Error("Expected an activity.");
  const changes: Record<string, string | number> = {};
  for (const key of Object.keys(data) as (keyof typeof data)[]) {
    if (data[key] !== original[key]) changes[key] = data[key];
  }

  if (original.source === "reminders") {
    const oldRef = doc(records("reminders"), original.id);
    const newRef = doc(records("activities"));
    await runTransaction(getOwnerFirestore(), async (tx) => {
      const snapshot = await tx.get(oldRef);
      if (!snapshot.exists())
        throw new Error("This activity changed. Reopen it from the agenda.");
      tx.set(newRef, { ...data, ...snapshot.data(), ...changes });
      tx.delete(oldRef);
    });
  } else if (Object.keys(changes).length) {
    await updateDoc(doc(records("activities"), original.id), changes);
  }
}

// Used by the existing Outputs tracker and PlannerItems forms.
export async function saveItem(
  kind: ItemKind,
  fields: PlannerFields,
  original?: PlannerItem,
) {
  const data = cleanFields(fields);
  if (kind === "activity") {
    const start = data.when.slice(11);
    const [hour, minute] = start.split(":").map(Number);
    const next = (hour * 60 + minute + 60) % 1440;
    await saveActivity(
      {
        ...data,
        category: original?.category ?? "Personal",
        end:
          original?.end ||
          `${String(Math.floor(next / 60)).padStart(2, "0")}:${String(next % 60).padStart(2, "0")}`,
        lead: original?.lead ?? 2880,
        link: original?.link ?? "",
      },
      original,
    );
    return;
  }

  if (!original) {
    await addDoc(records("outputs"), {
      ...data,
      dueDate: data.when,
      status: "",
    });
    return;
  }

  const changes: Record<string, string> = {};
  for (const key of ["title", "subject", "when", "notes"] as const) {
    if (data[key] !== original[key]) changes[key] = data[key];
  }
  if (changes.when) changes.dueDate = data.when;
  if (Object.keys(changes).length) {
    await updateDoc(doc(records("outputs"), original.id), changes);
  }
}

export function setOutputStatus(id: string, status: Status) {
  return updateDoc(doc(records("outputs"), id), {
    status,
    completedAt: status === "Done" ? serverTimestamp() : deleteField(),
  });
}

export function removeItem(item: PlannerItem) {
  return deleteDoc(doc(records(item.source), item.id));
}

function validateSlot(slot: ClassSlot) {
  if (!slot.subject.trim()) throw new Error("Enter a subject.");
  if (!Number.isInteger(slot.day) || slot.day < 0 || slot.day > 6) {
    throw new Error("Choose a valid day.");
  }
  if (
    !validTime.test(slot.start) ||
    !validTime.test(slot.end) ||
    slot.end <= slot.start
  ) {
    throw new Error("The end time must be later than the start time.");
  }
}

export async function saveSlot(slot: ClassSlot) {
  validateSlot(slot);
  await updateDoc(weekRef(), {
    [`slots.${slot.id}`]: {
      ...slot,
      subject: slot.subject.trim(),
      section: slot.section.trim(),
    },
  });
}

export function removeSlot(id: string) {
  return updateDoc(weekRef(), { [`slots.${id}`]: deleteField() });
}

function useWeek() {
  const [slots, setSlots] = useState<ClassSlot[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    let seeding = false;
    const ref = weekRef();

    async function seed() {
      if (seeding) return;
      seeding = true;
      try {
        await runTransaction(getOwnerFirestore(), async (tx) => {
          if (!(await tx.get(ref)).exists()) {
            tx.set(ref, { slots: {} });
          }
        });
      } catch (cause) {
        if (active) setError(errorText(cause));
      } finally {
        seeding = false;
      }
    }

    const stop = onSnapshot(
      ref,
      { includeMetadataChanges: true },
      (snapshot) => {
        if (!snapshot.exists()) {
          setSlots(null);
          if (!snapshot.metadata.fromCache) void seed();
          return;
        }
        try {
          const rows = Object.values(
            snapshot.data().slots ?? {},
          ) as ClassSlot[];
          rows.forEach(validateSlot);
          setSlots(
            rows.sort(
              (a, b) => a.day - b.day || a.start.localeCompare(b.start),
            ),
          );
          setError("");
        } catch (cause) {
          setError(errorText(cause));
        }
      },
      (cause) => setError(errorText(cause)),
    );

    return () => {
      active = false;
      stop();
    };
  }, []);

  return { slots, error };
}

function chronological(a: PlannerItem, b: PlannerItem) {
  return a.when.localeCompare(b.when) || a.title.localeCompare(b.title);
}

function useRecords(source: Source) {
  const [items, setItems] = useState<PlannerItem[] | null>(null);
  const [error, setError] = useState("");

  useEffect(
    () =>
      onSnapshot(
        records(source),
        { includeMetadataChanges: true },
        (snapshot) => {
          const rows: PlannerItem[] = [];
          const issues: string[] = [];
          for (const record of snapshot.docs) {
            try {
              rows.push(decode(record.id, source, record.data()));
            } catch (cause) {
              issues.push(errorText(cause));
            }
          }
          setItems(
            snapshot.empty && snapshot.metadata.fromCache
              ? null
              : rows.sort(chronological),
          );
          setError(issues.join(" "));
        },
        (cause) => setError(errorText(cause)),
      ),
    [source],
  );

  return { items, error };
}

export function usePlanner() {
  const week = useWeek();
  const outputs = useRecords("outputs");
  const current = useRecords("activities");
  const legacy = useRecords("reminders");
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const refresh = () => setNow(Date.now());
    const timer = window.setInterval(refresh, 15000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  const activityRows = useMemo(() => {
    if (current.items === null && legacy.items === null) return null;
    return [...(current.items ?? []), ...(legacy.items ?? [])].sort(
      chronological,
    );
  }, [current.items, legacy.items]);

  const agenda = useMemo(
    () =>
      [...(outputs.items ?? []), ...(activityRows ?? [])].sort(chronological),
    [outputs.items, activityRows],
  );

  const upcoming = useMemo(
    () =>
      agenda.filter((item) => {
        const remaining = itemTime(item) - now;
        return (
          item.status !== "Done" && remaining >= 0 && remaining <= 48 * 3600000
        );
      }),
    [agenda, now],
  );

  return {
    week,
    outputs,
    agenda,
    upcoming,
    now,
    today: schoolDate(now),
    activities: { items: activityRows, error: current.error || legacy.error },
  };
}

export type Planner = ReturnType<typeof usePlanner>;
