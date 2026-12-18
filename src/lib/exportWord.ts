import {
  PageBreak,
  ExternalHyperlink,
  AlignmentType,
  Document,
  Footer,
  Header,
  HeadingLevel,
  ImageRun,
  Packer,
  PageNumber,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
  BorderStyle,
  PageOrientation,
} from "docx";
import type { JSONContent as Node } from "@tiptap/core";
import type { PaperSettings } from "@/types/notes";
import { sheets } from "./paper";
const levels = [
  HeadingLevel.TITLE,
  HeadingLevel.HEADING_1,
  HeadingLevel.HEADING_2,
  HeadingLevel.HEADING_3,
  HeadingLevel.HEADING_4,
  HeadingLevel.HEADING_5,
  HeadingLevel.HEADING_6,
];
function run(n: Node) {
  const mark = (name: string) => n.marks?.find((m) => m.type === name);
  const style = mark("textStyle")?.attrs;
  const bg = mark("highlight")?.attrs?.color;
  const text = new TextRun({
    text: n.text || n.attrs?.latex || "",
    superScript: !!mark("superscript"),
    subScript: !!mark("subscript"),
    break: n.type === "hardBreak" ? 1 : undefined,
    bold: !!mark("bold"),
    italics: !!mark("italic"),
    underline: mark("underline") || mark("link") ? {} : undefined,
    strike: !!mark("strike"),
    font: mark("code") ? "Courier New" : style?.fontFamily,
    size: style?.fontSize
      ? Math.round(parseFloat(style.fontSize) * 2)
      : undefined,
    color: style?.color?.replace("#", ""),
    shading: bg ? { fill: bg.replace("#", "") } : undefined,
  });
  const href = mark("link")?.attrs?.href;
  return href && /^https?:/i.test(href)
    ? new ExternalHyperlink({ link: href, children: [text] })
    : text;
}
function render(nodes: Node[], level = 0): Array<Paragraph | Table> {
  const out: Array<Paragraph | Table> = [];
  for (const n of nodes) {
    const children = n.content || [],
      a = n.attrs || {};
    if (n.type === "paperBreak") {
      out.push(new Paragraph({ children: [new PageBreak()] }));
      continue;
    }
    if (n.type === "table") {
      out.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: children.map(
            (row) =>
              new TableRow({
                children: (row.content || []).map(
                  (c) => new TableCell({ children: render(c.content || []) }),
                ),
              }),
          ),
        }),
      );
    } else if (
      ["bulletList", "taskList", "orderedList"].includes(n.type || "")
    ) {
      children.forEach((item, i) => {
        const marker =
          n.type === "taskList"
            ? item.attrs?.checked
              ? "☑ "
              : "☐ "
            : n.type === "orderedList"
              ? Number(a.start || 1) + i + ". "
              : "• ";
        const parts = item.content || [];
        out.push(
          ...render(
            parts.map((b, j) =>
              j
                ? b
                : {
                    ...b,
                    content: [
                      { type: "text", text: marker },
                      ...(b.content || []),
                    ],
                  },
            ),
            level + 1,
          ),
        );
      });
    } else if (
      ["blockquote", "details", "detailsContent"].includes(n.type || "")
    )
      out.push(...render(children, level + 1));
    else if (
      n.type === "image" &&
      /^data:image\/(jpeg|png);base64,/.test(a.src)
    ) {
      const w = Math.min(
        480,
        Number(a.width) || Number(a.naturalWidth) || 440,
        Math.floor(690 / (a.ratio || 1)),
      );
      out.push(
        new Paragraph({
          children: [
            new ImageRun({
              type: a.src.startsWith("data:image/png") ? "png" : "jpg",
              data: Uint8Array.from(atob(a.src.split(",")[1]), (x) =>
                x.charCodeAt(0),
              ),
              transformation: {
                width: w,
                height: Math.round(w * (a.ratio || 0.7)),
              },
            }),
          ],
        }),
      );
    } else
      out.push(
        new Paragraph({
          children:
            n.type === "image"
              ? [new TextRun(a.alt || "Image")]
              : children.map(run),
          heading: n.type === "heading" ? levels[a.level] : undefined,
          alignment: (
            {
              left: AlignmentType.LEFT,
              right: AlignmentType.RIGHT,
              center: AlignmentType.CENTER,
              justify: AlignmentType.JUSTIFIED,
            } as const
          )[a.textAlign as "left"],
          indent: { left: 540 * (level + Number(a.inset || 0)) },
          spacing: { line: Math.round(240 * Number(a.spacing || 1.15)) },
          border:
            n.type === "horizontalRule"
              ? {
                  bottom: {
                    style: BorderStyle.SINGLE,
                    size: 6,
                    color: "727272",
                  },
                }
              : undefined,
        }),
      );
  }
  return out;
}
export async function exportWord(doc: Node, p: PaperSettings, title: string) {
  const [w, h] = sheets[p.size],
    margin = p.margin * 1440;
  const measure = async (n: Node): Promise<void> => {
    if (n.type === "image" && n.attrs?.src?.startsWith("data:image/")) {
      const img = new Image();
      img.src = n.attrs.src;
      await img.decode();
      n.attrs.naturalWidth = img.naturalWidth;
      n.attrs.ratio = img.height / img.width;
    }
    await Promise.all((n.content || []).map(measure));
  };
  await measure(doc);
  const file = new Document({
    title,
    styles: { default: { document: { run: { font: "Arial", size: 22 } } } },
    sections: [
      {
        properties: {
          page: {
            size: {
              width: w * 15,
              height: h * 15,
              orientation: p.landscape
                ? PageOrientation.LANDSCAPE
                : PageOrientation.PORTRAIT,
            },
            margin: {
              top: margin,
              left: margin,
              bottom: margin,
              right: margin,
              header: margin / 2,
              footer: margin / 2,
            },
          },
        },
        headers: {
          default: new Header({ children: [new Paragraph(p.header)] }),
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                children: [
                  new TextRun({
                    children: p.numbers
                      ? [p.footer + "  ", PageNumber.CURRENT]
                      : [p.footer],
                  }),
                ],
              }),
            ],
          }),
        },
        children: render(doc.content || []),
      },
    ],
  });
  const blob = await Packer.toBlob(file),
    a = document.createElement("a");
  a.download =
    (title || "Untitled document").replace(/[\\/:*?"<>|]/g, "-") + ".docx";
  a.href = URL.createObjectURL(blob);
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
