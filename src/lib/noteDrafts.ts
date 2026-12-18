import type { Note } from "@/types/notes";

// Serialise writes so a slow transaction can't resurrect a draft after acknowledgement.
let db: Promise<IDBDatabase> | undefined;
function drafts() {
  return (db ??= new Promise((resolve, reject) => {
    const request = indexedDB.open("emerald-draft-buffer", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("drafts");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(Error("Storage blocked"));
  }));
}
export async function saveDraft(key: string, n: Note, acknowledge = false) {
  const database = await drafts();
  return new Promise<void>((resolve, reject) => {
    const tx = database.transaction("drafts", "readwrite"),
      s = tx.objectStore("drafts");
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
    if (!acknowledge) {
      s.put(n, key);
      return;
    }
    const get = s.get(key);
    get.onsuccess = () => {
      if (get.result && get.result.operation === n.operation) s.delete(key);
    };
  });
}
export async function loadDrafts(prefix: string) {
  const database = await drafts();
  return new Promise<Note[]>((resolve, reject) => {
    const request = database
      .transaction("drafts")
      .objectStore("drafts")
      .getAll(IDBKeyRange.bound(prefix, prefix + "\uffff"));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
