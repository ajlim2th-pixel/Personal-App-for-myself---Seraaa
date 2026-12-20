type Version = { revision?: string; updatedAt?: number; updated?: number };
export function revision(data: Version) {
  return data.revision || "legacy-" + (data.updatedAt ?? data.updated ?? 0);
}
export function saveDecision(
  remote: Version | undefined,
  base: string | undefined,
  operation: string,
) {
  if (remote?.revision === operation) return "acknowledged";
  if (remote ? revision(remote) === base : base === "new") return "save";
  return "recover";
}

export function retryDelay(code: string, attempt: number) {
  if (
    ![
      "unavailable",
      "deadline-exceeded",
      "aborted",
      "internal",
      "unknown",
      "cancelled",
    ].includes(code)
  )
    return null;
  return Math.min(60000, 2000 * 2 ** Math.min(5, attempt));
}

// On a tie the synchronous copy may already include an acknowledged
// base revision that the asynchronous buffer hasn't received yet.
export function newerDraft<T extends Version>(
  current: T | undefined,
  buffered: T,
) {
  return !current || (buffered.updatedAt ?? 0) > (current.updatedAt ?? 0)
    ? buffered
    : current;
}
