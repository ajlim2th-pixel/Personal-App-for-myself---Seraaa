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
