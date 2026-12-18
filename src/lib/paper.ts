import { forMarkdown } from "./paperNodes";
import type { JSONContent, Editor } from "@tiptap/core";
import type { Note, PaperSettings } from "@/types/notes";
export const standard: PaperSettings = {
  size: "A4",
  landscape: false,
  margin: 1,
  header: "",
  footer: "",
  numbers: false,
};
export const sheets = {
  A4: [794, 1123],
  "Short bond": [816, 1056],
  "Long bond": [816, 1248],
};
export function dimensions(p: PaperSettings) {
  const [a, b] = sheets[p.size];
  return {
    width: p.landscape ? b : a,
    height: p.landscape ? a : b,
    margin: Math.round(p.margin * 96),
  };
}
function escape(s: string) {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
export function layout(p: PaperSettings) {
  const { width, height, margin } = dimensions(p);
  const top = p.header ? (margin - 16) / 2 : margin / 2,
    bottom = p.footer || p.numbers ? (margin - 16) / 2 : margin / 2;
  return {
    pageWidth: width,
    pageHeight: height,
    marginLeft: margin,
    marginRight: margin,
    marginTop: top,
    marginBottom: bottom,
    contentMarginTop: top,
    contentMarginBottom: bottom,
    headerLeft: escape(p.header),
    headerRight: "",
    footerLeft: escape(p.footer),
    footerRight: p.numbers ? "{page}" : "",
    pageGap: 20,
    pageBreakBackground: "#f8fafd",
    pageGapBorderColor: "#c7cacf",
    pageGapBorderSize: 1,
  };
}
function inline(value: string): JSONContent[] {
  const marks: Record<string, string> = {
    "**": "bold",
    "*": "italic",
    "`": "code",
    "~~": "strike",
  };
  return value
    .split(/(\n|`[^`\n]+`|\*\*[^*\n]+\*\*|~~[^~\n]+~~|\*[^*\n]+\*)/g)
    .flatMap((x, i): JSONContent[] => {
      if (!x) return [];
      if (x === "\n") return [{ type: "hardBreak" }];
      if (i % 2 === 0) return [{ type: "text", text: x }];
      const m = marks[x.slice(0, 2)] ? x.slice(0, 2) : x[0];
      return [
        {
          type: "text",
          text: x.slice(m.length, -m.length),
          marks: [{ type: marks[m] }],
        },
      ];
    });
}
const paragraph = (text: string) => ({
  type: "paragraph",
  content: inline(text),
});
// Import original blocks in memory. Opening a note does not write a migration.
export function readDoc(n: Note): JSONContent {
  if (n.rich) return JSON.parse(n.rich);
  const content: JSONContent[] = [],
    stack: JSONContent[] = [];
  for (const b of n.blocks) {
    const t = b.text;
    if (["bullet", "numbered", "todo"].includes(b.type)) {
      const task = b.type === "todo",
        type = task
          ? "taskList"
          : b.type === "numbered"
            ? "orderedList"
            : "bulletList";
      const level = Math.min(stack.length, b.indent);
      stack.length = Math.min(stack.length, level + 1);
      if (stack[level]?.type !== type) {
        const list: JSONContent = { type, content: [] };
        if (level) stack[level - 1].content!.at(-1)!.content!.push(list);
        else content.push(list);
        stack[level] = list;
      }
      stack[level].content!.push({
        type: task ? "taskItem" : "listItem",
        attrs: task ? { checked: !!b.checked } : {},
        content: [paragraph(t)],
      });
      continue;
    }
    stack.length = 0;
    switch (b.type) {
      case "h1":
      case "h2":
      case "h3":
        content.push({
          type: "heading",
          attrs: { level: Number(b.type[1]) },
          content: inline(t),
        });
        break;
      case "divider":
        content.push({ type: "horizontalRule" });
        break;
      case "toggle":
        content.push({
          type: "details",
          attrs: { open: !!b.open },
          content: [
            { type: "detailsSummary", content: inline(t) },
            { type: "detailsContent", content: [paragraph(b.body || "")] },
          ],
        });
        break;
      case "callout":
      case "quote":
        content.push({
          type: "blockquote",
          content: [
            paragraph((b.type === "callout" ? (b.icon || "💡") + " " : "") + t),
          ],
        });
        break;
      case "code":
        content.push({
          type: "codeBlock",
          attrs: { language: b.language || null },
          content: t ? [{ type: "text", text: t }] : [],
        });
        break;
      case "table":
        content.push({
          type: "table",
          content: b.rows?.map((r) => ({
            type: "tableRow",
            content: r.cells.map((c) => ({
              type: "tableCell",
              content: [paragraph(c)],
            })),
          })),
        });
        break;
      default:
        content.push(paragraph(t));
    }
  }
  return { type: "doc", content };
}
export function snapshot(editor: Editor): Partial<Note> {
  const doc = editor.getJSON(),
    rich = JSON.stringify(doc);
  // Don't duplicate image bytes in the searchable preview.
  function strip(n: JSONContent) {
    if (n.type === "image") n.attrs = { alt: n.attrs?.alt || "Image", src: "" };
    n.content?.forEach(strip);
  }
  strip(doc);
  const text = editor.markdown?.serialize(forMarkdown(doc)) ?? editor.getText();
  return {
    rich,
    words: editor.getText().match(/\S+/g)?.length || 0,
    blocks: [{ id: "document", type: "paragraph", text, indent: 0 }],
  };
}
export function printStyle(p: PaperSettings) {
  const { width, height } = dimensions(p);
  const quote = (v: string) => JSON.stringify(v.replace(/[\r\n]/g, " "));
  return (
    "@page {size:" +
    width +
    "px " +
    height +
    "px; margin:" +
    p.margin +
    "in; @top-left {content:" +
    quote(p.header) +
    ";font:10pt Arial} @bottom-left {content:" +
    quote(p.footer) +
    ";font:10pt Arial} @bottom-right {content:" +
    (p.numbers ? "counter(page)" : "none") +
    ";font:10pt Arial}}"
  );
}
