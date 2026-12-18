import { courseName } from "@/lib/courses";

export const starters = [
  "CPE 104L",
  "COE 104",
  "COE 105L",
  "AE 101",
  "CPE 103",
  "RPH-101",
  "CPE 105",
  "STS 101",
  "General",
];
export const colors = [
  "#34D399",
  "#60A5FA",
  "#C084FC",
  "#FB7185",
  "#FBBF24",
  "#2DD4BF",
];
export const kinds = {
  paragraph: "Text",
  h1: "Heading 1",
  h2: "Heading 2",
  h3: "Heading 3",
  bullet: "Bulleted list",
  numbered: "Numbered list",
  todo: "To-do",
  toggle: "Toggle",
  callout: "Callout",
  quote: "Quote",
  code: "Code",
  divider: "Divider",
  table: "Table",
};
export type Kind = keyof typeof kinds;
export type Block = {
  id: string;
  type: Kind;
  text: string;
  indent: number;
  checked?: boolean;
  open?: boolean;
  body?: string;
  icon?: string;
  language?: string;
  rows?: { cells: string[] }[];
};
export type Subject = {
  id: string;
  name: string;
  icon: string;
  color: string;
  order: number;
  createdAt: number;
  updatedAt: number;
};
export type PaperSettings = {
  size: "A4" | "Short bond" | "Long bond";
  landscape: boolean;
  margin: number;
  header: string;
  footer: string;
  numbers: boolean;
};
export type Note = {
  revision?: string;
  operation?: string;
  conflictOf?: string;
  tags?: string[];
  sources?: string[];
  schemaVersion?: number;
  rich?: string;
  paper?: PaperSettings;
  words?: number;
  id: string;
  subjectId: string;
  parentId: string | null;
  title: string;
  icon: string;
  blocks: Block[];
  isPinned: boolean;
  wordCount: number;
  createdAt: number;
  updatedAt: number;
  file?: { name: string; url: string } | null;
  link?: string;
};
export const uid = () => crypto.getRandomValues(new Uint32Array(4)).join("-");
export const lists: Kind[] = ["bullet", "numbered", "todo"];
export const indents: Kind[] = [...lists, "toggle"];
export function block(type: Kind = "paragraph", text = ""): Block {
  return { id: uid(), type, text, indent: 0 };
}
export function convert(b: Block, type: Kind): Block {
  const next: Block = {
    id: b.id,
    type,
    text: b.text,
    indent: indents.includes(type) ? b.indent : 0,
  };
  if (type === "code") next.language = b.language || "cpp";
  if (type === "toggle")
    Object.assign(next, { body: b.body || "", open: true });
  if (type === "callout") next.icon = b.icon || "💡";
  if (type === "todo") next.checked = !!b.checked;
  if (type === "table")
    next.rows = b.rows || [{ cells: [b.text, ""] }, { cells: ["", ""] }];
  if (type === "table" || type === "divider") next.text = "";
  return next;
}
export function numbers(blocks: Block[]) {
  const count = [0, 0, 0, 0];
  return blocks.map((b) => {
    count.fill(0, b.indent + 1);
    return b.type === "numbered" ? ++count[b.indent] : (count[b.indent] = 0);
  });
}
export function markdown(n: Note, heading = true) {
  const order = numbers(n.blocks);
  const lines = n.blocks.map((b, i) => {
    const pad = "    ".repeat(b.indent),
      t = b.text;
    switch (b.type) {
      case "h1":
        return "# " + t;
      case "h2":
        return "## " + t;
      case "h3":
        return "### " + t;
      case "bullet":
      case "numbered":
      case "todo": {
        const mark =
          b.type === "bullet"
            ? "- "
            : b.type === "numbered"
              ? order[i] + ". "
              : b.checked
                ? "- [x] "
                : "- [ ] ";
        return pad + mark + t.replaceAll("\n", "\n" + pad + "    ");
      }
      case "quote":
        return "> " + t.replaceAll("\n", "\n> ");
      case "callout":
        return "> " + (b.icon || "💡") + " " + t.replaceAll("\n", "\n> ");
      case "toggle":
        return (
          pad +
          "<details><summary>" +
          t.replaceAll("&", "&amp;").replaceAll("<", "&lt;") +
          "</summary>\n\n" +
          (b.body || "") +
          "\n\n</details>"
        );
      case "divider":
        return "---";
      case "code": {
        const fence = "`".repeat(
          (t.match(/`+/g) || []).reduce<number>(
            (m, x) => Math.max(m, x.length + 1),
            3,
          ),
        );
        return fence + (b.language || "cpp") + "\n" + t + "\n" + fence;
      }
      case "table": {
        const rows = b.rows || [];
        const out = rows.map(
          (r) =>
            "| " +
            r.cells
              .map((c) => c.replaceAll("|", "\\|").replaceAll("\n", "<br>"))
              .join(" | ") +
            " |",
        );
        if (rows.length)
          out.splice(
            1,
            0,
            "| " + rows[0].cells.map(() => "---").join(" | ") + " |",
          );
        return out.join("\n");
      }
      default:
        return t;
    }
  });
  const title = [n.icon, n.title || "Untitled"].filter(Boolean).join(" ");
  return (heading ? "# " + title + "\n\n" : "") + lines.join("\n\n");
}
export function counted(n: Note): Note {
  if (n.rich && typeof n.words === "number")
    return { ...n, wordCount: n.words };
  const words = n.blocks
    .flatMap((b) => [b.text, b.body, ...(b.rows || []).flatMap((r) => r.cells)])
    .join(" ");
  return { ...n, wordCount: words.match(/\S+/g)?.length || 0 };
}
export function legacySubject(label: string, subjects: Subject[]) {
  const clean = (s: string) => s.toLowerCase().replace(/\W/g, "");
  const index = starters.findIndex(
    (x) => clean(x) === clean(label) || clean(courseName(x)) === clean(label),
  );
  return (
    subjects.find((s) => s.id === "start-" + index || s.name === label) ||
    subjects.find((s) => s.name === "General") ||
    subjects[0]
  );
}
export function pack(n: Note, subject: string) {
  const body = markdown(n, false);
  // Keep a bounded preview for the existing Library and deskbot.
  return {
    ...n,
    subject,
    body: body.slice(0, 12000),
    tasks: [],
    updated: n.updatedAt,
    pinned: n.isPinned,
  };
}
export const bytes = (value: unknown) =>
  new TextEncoder().encode(JSON.stringify(value)).length;
