"use client";

import { useEffect, useState } from "react";
import { onSnapshot, query, where } from "firebase/firestore";
import { ownerCollection, type OwnerCollection } from "@/lib/firebase";

export function datedRecords(
  name: OwnerCollection,
  start: string,
  end: string,
) {
  return query(
    ownerCollection(name),
    where("date", ">=", start),
    where("date", "<=", end),
  );
}

export function useRecords<T>(
  name: OwnerCollection,
  start?: string,
  end?: string,
) {
  const [rows, setRows] = useState<Record<string, T> | null>(null);
  const [error, setError] = useState("");
  const [sync, setSync] = useState("");
  useEffect(() => {
    try {
      return onSnapshot(
        start && end ? datedRecords(name, start, end) : ownerCollection(name),
        { includeMetadataChanges: true },
        (snapshot) => {
          setRows(
            Object.fromEntries(snapshot.docs.map((d) => [d.id, d.data() as T])),
          );
          setSync(
            snapshot.metadata.hasPendingWrites
              ? "Sync pending"
              : snapshot.metadata.fromCache
                ? "Cached"
                : "Synced",
          );
          setError("");
        },
        (e) => setError(e.message),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load records.");
    }
  }, [name, start, end]);
  return { rows, error, sync };
}
