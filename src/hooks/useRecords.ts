"use client";

import { useEffect, useState } from "react";
import { onSnapshot } from "firebase/firestore";
import { ownerCollection, type OwnerCollection } from "@/lib/firebase";

export function useRecords<T>(name: OwnerCollection) {
  const [rows, setRows] = useState<Record<string, T> | null>(null);
  const [error, setError] = useState("");
  const [sync, setSync] = useState("");
  useEffect(() => {
    try {
      return onSnapshot(
        ownerCollection(name),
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
  }, [name]);
  return { rows, error, sync };
}
