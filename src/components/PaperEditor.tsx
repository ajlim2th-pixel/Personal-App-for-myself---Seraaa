"use client";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import { Extension } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import {
  Details,
  DetailsContent,
  DetailsSummary,
} from "@tiptap/extension-details";
import { TextStyleKit } from "@tiptap/extension-text-style";
import { TextAlign } from "@tiptap/extension-text-align";
import { Highlight } from "@tiptap/extension-highlight";
import { Image as Picture } from "@tiptap/extension-image";
import { TableKit } from "@tiptap/extension-table";
import { Markdown } from "@tiptap/markdown";
import { PaginationPlus } from "tiptap-pagination-plus";
import {
  ArrowLeft,
  FileText,
  Star,
  FolderInput,
  CloudCheck,
  CloudOff,
  Undo2,
  Redo2,
  Printer,
  Minus,
  Plus,
  Bold,
  Italic,
  Underline,
  Strikethrough,
  Highlighter,
  Link2,
  Image as ImageIcon,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  ListChecks,
  ListOrdered,
  List,
  IndentIncrease,
  IndentDecrease,
  RemoveFormatting,
  PanelLeft,
  Search,
  Settings2,
  ChevronDown,
  Table2,
  Type,
  Pencil,
  Eye,
  X,
  Check,
} from "lucide-react";
import { Modal } from "./NotesSidebar";
import {
  standard,
  dimensions,
  layout,
  readDoc,
  snapshot,
  sheets,
  printStyle,
} from "@/lib/paper";
import type { Note, PaperSettings } from "@/types/notes";
import type { Workspace } from "@/hooks/useNotes";

type Props = {
  note: Note;
  w: Workspace;
  size: number;
  status: string;
  patch: (data: Partial<Note>) => void;
  modal: (name: string) => void;
  notify: (msg: string) => void;
  open: (id: string) => void;
  parent?: Note;
  kids: Note[];
} & Record<
  | "save"
  | "exit"
  | "browse"
  | "create"
  | "subpage"
  | "duplicate"
  | "copy"
  | "download",
  () => void
>;
import { SearchMarks, matches, searchKey } from "@/lib/paperSearch";
const fonts = [
  "Arial",
  "Calibri",
  "Cambria",
  "Comic Sans MS",
  "Courier New",
  "Georgia",
  "Garamond",
  "Helvetica",
  "Impact",
  "Tahoma",
  "Times New Roman",
  "Trebuchet MS",
  "Verdana",
];
const palette = [
  "#000000",
  "#434343",
  "#666666",
  "#999999",
  "#cccccc",
  "#ffffff",
  "#cc0000",
  "#e69138",
  "#ffd966",
  "#38761d",
  "#0b57d0",
  "#674ea7",
  "#f4cccc",
  "#fce5cd",
  "#fff2cc",
  "#d9ead3",
  "#cfe2f3",
  "#ead1dc",
  "#ff0000",
  "#ff9900",
  "#ffff00",
  "#00ff00",
  "#00ffff",
  "#ff00ff",
];
const ParagraphStyle = Extension.create({
  name: "paperParagraph",
  addGlobalAttributes() {
    return [
      {
        types: ["paragraph", "heading"],
        attributes: {
          spacing: {
            default: null,
            parseHTML: (el) => el.style.lineHeight || null,
            renderHTML: (a) =>
              a.spacing ? { style: "line-height:" + a.spacing } : {},
          },
          inset: {
            default: 0,
            parseHTML: (el) =>
              Math.min(
                8,
                Math.max(
                  0,
                  Math.round((parseFloat(el.style.marginLeft) || 0) / 36),
                ),
              ),
            renderHTML: (a) =>
              a.inset ? { style: "margin-left:" + a.inset * 36 + "px" } : {},
          },
        },
      },
    ];
  },
});
function Setup({
  paper,
  close,
  apply,
}: {
  paper: PaperSettings;
  close: () => void;
  apply: (paper: PaperSettings) => void;
}) {
  const [v, set] = useState(paper);
  return (
    <Modal title="Page setup" close={close}>
      <form
        className="pd-form"
        onSubmit={(e) => {
          e.preventDefault();
          apply(v);
          close();
        }}
      >
        <label>
          Paper size
          <select
            value={v.size}
            onChange={(e) =>
              set({ ...v, size: e.target.value as PaperSettings["size"] })
            }
          >
            {Object.keys(sheets).map((s, i) => (
              <option key={s} value={s}>
                {s} · {["210 × 297 mm", "8.5 × 11 in", "8.5 × 13 in"][i]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Orientation
          <select
            value={v.landscape ? "Landscape" : "Portrait"}
            onChange={(e) =>
              set({ ...v, landscape: e.target.value === "Landscape" })
            }
          >
            <option>Portrait</option>
            <option>Landscape</option>
          </select>
        </label>
        <label>
          Margins in inches
          <input
            required
            type="number"
            step=".05"
            min=".35"
            max="2"
            value={v.margin || ""}
            onChange={(e) => set({ ...v, margin: Number(e.target.value) })}
          />
        </label>
        <label>
          Header
          <input
            maxLength={72}
            value={v.header}
            onChange={(e) => set({ ...v, header: e.target.value })}
          />
        </label>
        <label>
          Footer
          <input
            maxLength={72}
            value={v.footer}
            onChange={(e) => set({ ...v, footer: e.target.value })}
          />
        </label>
        <label>
          <input
            type="checkbox"
            checked={v.numbers}
            onChange={(e) => set({ ...v, numbers: e.target.checked })}
          />{" "}
          Show page numbers
        </label>
        <button className="pd-primary">Apply</button>
      </form>
    </Modal>
  );
}
export default function PaperEditor(p: Props) {
  const { note, w, patch, notify, modal } = p;
  const paper = note.paper ?? standard;
  const { width, height, margin } = dimensions(paper);
  const [menu, setMenu] = useState(""),
    [popup, dialog] = useState(""),
    [zoom, setZoom] = useState("Fit"),
    [room, resize] = useState(0),
    [ruler, setRuler] = useState(true),
    [view, read] = useState(false);
  const [query, find] = useState(""),
    [replacement, replace] = useState(""),
    [cursor, step] = useState(0);
  const [pages, count] = useState(1),
    [page, position] = useState(1),
    [anchor, place] = useState({ top: 0, left: 0 });
  const [flow, reflow] = useState(
      () =>
        typeof window !== "undefined" &&
        window.matchMedia("(max-width: 600px)").matches,
    ),
    [outline, outlineOpen] = useState(false);
  const pane = useRef<HTMLDivElement>(null),
    upload = useRef<HTMLInputElement>(null),
    bar = useRef<HTMLDivElement>(null);
  const [initial] = useState(() => readDoc(note));
  const [sizeText, setSize] = useState("");
  const latest = useRef(p);
  useLayoutEffect(() => {
    latest.current = p;
  });
  const stored = useRef(note.rich);
  const editor = useEditor({
    immediatelyRender: false,
    shouldRerenderOnTransaction: true,
    extensions: [
      StarterKit.configure({
        link: { openOnClick: false, autolink: true },
        heading: { levels: [1, 2, 3, 4, 5, 6] },
      }),
      TextStyleKit,
      ParagraphStyle,
      SearchMarks,
      TextAlign.configure({ types: ["heading", "paragraph"] }),
      Highlight.configure({ multicolor: true }),
      Picture.configure({ allowBase64: true }),
      TableKit,
      TaskList,
      TaskItem.configure({ nested: true }),
      Details.configure({ persist: true }),
      DetailsContent,
      DetailsSummary,
      Markdown,
      PaginationPlus.configure(layout(paper)),
    ],
    content: initial,
    editorProps: {
      attributes: {
        class: "pd-body",
        role: "textbox",
        "aria-label": "Document body",
        "aria-multiline": "true",
        spellcheck: "true",
      },
      handleDOMEvents: {
        paste: (_, e) => {
          const image = Array.from(e.clipboardData?.files ?? []).find((f) =>
            f.type.startsWith("image/"),
          );
          if (!image) return false;
          e.preventDefault();
          void insertImage(image);
          return true;
        },
      },
    },
    onUpdate: ({ editor }) => {
      const next = snapshot(editor);
      stored.current = next.rich;
      latest.current.patch(next);
    },
  });
  const scale = flow
    ? 1
    : zoom === "Fit"
      ? Math.min(
          1,
          Math.max(
            0.22,
            ((room || width + 48) - (room < 650 ? 16 : 48)) / width,
          ),
        )
      : Number(zoom) / 100;
  useLayoutEffect(() => {
    const el = pane.current;
    if (!editor || !el) return;
    const ro = new ResizeObserver(() => {
      resize(el.clientWidth);
      count(
        Math.max(1, editor.view.dom.querySelectorAll(".rm-page-break").length),
      );
    });
    ro.observe(el);
    ro.observe(editor.view.dom);
    return () => ro.disconnect();
  }, [editor]);
  useEffect(() => {
    if (!editor || stored.current === note.rich) return;
    stored.current = note.rich;
    editor.commands.setContent(readDoc(note), { emitUpdate: false });
  }, [editor, note]);
  useLayoutEffect(() => {
    if (!editor) return;
    const a = layout(paper);
    editor
      .chain()
      .updatePageWidth(a.pageWidth)
      .updatePageHeight(a.pageHeight)
      .updateMargins({
        left: a.marginLeft,
        right: a.marginRight,
        top: a.marginTop,
        bottom: a.marginBottom,
      })
      .updateContentMargins({
        top: a.contentMarginTop,
        bottom: a.contentMarginBottom,
      })
      .updateHeaderContent(a.headerLeft, "")
      .updateFooterContent(a.footerLeft, a.footerRight)
      .run();
  }, [
    editor,
    paper.size,
    paper.landscape,
    paper.margin,
    paper.header,
    paper.footer,
    paper.numbers,
  ]);
  useEffect(() => {
    if (!editor) return;
    if (flow) editor.commands.disablePagination();
    else editor.commands.enablePagination();
  }, [editor, flow]);
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if (document.querySelector("dialog[open]")) return;
      if (e.key === "Escape") {
        setMenu("");
        dialog("");
        outlineOpen(false);
        return;
      }
      if (!editor || e.isComposing || (!e.ctrlKey && !e.metaKey) || e.altKey)
        return;
      if (
        e.target instanceof Element &&
        e.target !== document.body &&
        !e.target.closest(".pd-editor")
      )
        return;
      const key = e.key.toLowerCase();
      if (key === "f" || key === "h") {
        e.preventDefault();
        dialog("Find");
      }
      if (key === "p") {
        e.preventDefault();
        window.print();
      }
    }
    function outside(e: PointerEvent) {
      if (!bar.current?.contains(e.target as Node)) setMenu("");
    }
    window.addEventListener("keydown", keys, true);
    document.addEventListener("pointerdown", outside);
    return () => {
      window.removeEventListener("keydown", keys, true);
      document.removeEventListener("pointerdown", outside);
    };
  }, [editor]);
  async function insertImage(file: File) {
    if (!editor || editor.isDestroyed || !editor.isEditable) return;
    try {
      const url = URL.createObjectURL(file);
      const img = new window.Image();
      try {
        img.src = url;
        await img.decode();
      } finally {
        URL.revokeObjectURL(url);
      }
      const c = document.createElement("canvas");
      const ratio = Math.min(1, 1200 / Math.max(img.width, img.height));
      c.width = Math.max(1, Math.round(img.width * ratio));
      c.height = Math.max(1, Math.round(img.height * ratio));
      const ctx = c.getContext("2d")!;
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      const src = c.toDataURL("image/jpeg", 0.78);
      if (latest.current.size + src.length > 965 * 1024) {
        notify(
          "Image too large for this note. Crop it or use a smaller image.",
        );
        return;
      }
      if (!editor.isDestroyed)
        editor.chain().focus().setImage({ src, alt: file.name }).run();
    } catch {
      notify("Unable to insert image. Try a JPEG or PNG.");
    }
  }
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const q = popup === "Find" ? query : "";
    editor.view.dispatch(
      editor.state.tr
        .setMeta(searchKey, { query: q, cursor })
        .setMeta("addToHistory", false),
    );
    if (q)
      editor.view.dom
        .querySelector(".pd-current")
        ?.scrollIntoView({ block: "nearest" });
  }, [editor, query, cursor, popup]);
  if (!editor) return <div className="pd-loading">Opening document…</div>;
  const ed = editor,
    chain = () => ed.chain().focus();
  const marks = ed.getAttributes("textStyle"),
    heading = ed.getAttributes("heading").level || 0;
  const para = heading ? "heading" : "paragraph",
    style = ed.getAttributes(para);
  const pt =
    parseFloat(marks.fontSize) ||
    [11, 20, 16, 14, 12, 11, 10][heading as number] ||
    11;
  function fontSize(v: number) {
    if (Number.isFinite(v) && v > 0)
      chain()
        .setFontSize(Math.max(6, Math.min(144, v)) + "pt")
        .run();
    setSize("");
  }
  function indent(d: number) {
    const kind = ed.isActive("taskItem")
      ? "taskItem"
      : ed.isActive("listItem")
        ? "listItem"
        : "";
    if (kind) {
      if (d === 1) chain().sinkListItem(kind).run();
      else chain().liftListItem(kind).run();
    } else
      chain()
        .updateAttributes(para, {
          inset: Math.max(0, Math.min(8, (style.inset || 0) + d)),
        })
        .run();
  }
  function openMenu(name: string, el: HTMLElement) {
    const r = el.getBoundingClientRect(),
      b = bar.current!.getBoundingClientRect();
    place({
      top: r.bottom - b.top + 3,
      left: Math.max(4, Math.min(r.left - b.left, b.width - 278)),
    });
    setMenu(menu === name ? "" : name);
  }
  function tool(
    name: string,
    icon: ReactNode,
    run?: (el: HTMLButtonElement) => unknown,
    active = false,
    disabled = false,
  ) {
    return (
      <button
        key={name}
        type="button"
        title={name}
        aria-label={name}
        aria-pressed={active || menu === name}
        disabled={disabled}
        onMouseDown={(e) => e.preventDefault()}
        onClick={(e) => {
          if (run) {
            setMenu("");
            run(e.currentTarget);
          } else openMenu(name, e.currentTarget);
        }}
      >
        {icon}
      </button>
    );
  }
  const gap = <i className="pd-sep" />;
  const align = ["left", "center", "right", "justify"];
  const icons = [
    <AlignLeft key="l" />,
    <AlignCenter key="c" />,
    <AlignRight key="r" />,
    <AlignJustify key="j" />,
  ];
  const activeAlign = Math.max(0, align.indexOf(style.textAlign));
  const headings: { text: string; pos: number; level: number }[] = [];
  const hits = matches(ed.state.doc, popup === "Find" ? query : "");
  if (outline)
    ed.state.doc.descendants((n, pos) => {
      if (n.type.name === "heading")
        headings.push({
          text: n.textContent,
          pos: pos + 1,
          level: n.attrs.level,
        });
    });
  function go(i: number) {
    if (!hits.length) return;
    const n = (i + hits.length) % hits.length;
    step(n);
    ed.chain().setTextSelection(hits[n]).scrollIntoView().run();
  }
  function substitute(all: boolean) {
    if (!hits.length || view) return;
    const tr = ed.state.tr;
    for (const hit of all
      ? hits.slice().reverse()
      : [hits[cursor % hits.length]])
      tr.insertText(replacement, hit.from, hit.to);
    ed.view.dispatch(tr.scrollIntoView());
    step(0);
  }
  type Action = [string, () => unknown, string?];
  const setup = () => dialog("Page setup"),
    image = () => upload.current?.click(),
    link = () => dialog("Link");
  const print = () => window.print();
  const word = async () => {
    try {
      notify("Preparing Word document…");
      const { exportWord } = await import("@/lib/exportWord");
      await exportWord(ed.getJSON(), paper, note.title);
    } catch {
      notify("Word export failed. Try printing to PDF.");
    }
  };
  const table: Action[] = ed.isActive("table")
    ? [
        ["Add row below", () => chain().addRowAfter().run()],
        ["Add column right", () => chain().addColumnAfter().run()],
        ["Delete row", () => chain().deleteRow().run()],
        ["Delete column", () => chain().deleteColumn().run()],
        ["Toggle header row", () => chain().toggleHeaderRow().run()],
        ["Delete table", () => chain().deleteTable().run()],
      ]
    : [["Insert table", () => dialog("Table")]];
  const menus: Record<string, Action[]> = {
    File: [
      ["New document", p.create],
      ["Make a copy", p.duplicate],
      ["Move to subject", () => dialog("Move")],
      ["Save now", p.save, "Ctrl S"],
      ["Page setup", setup],
      ["Download Word (.docx)", word],
      ["Export Markdown", p.download],
      ["Print / Save PDF", print, "Ctrl P"],
      ["Delete document", () => modal("delete")],
    ],
    Edit: [
      ["Undo", () => chain().undo().run(), "Ctrl Z"],
      ["Redo", () => chain().redo().run(), "Ctrl Shift Z"],
      ["Select all", () => chain().selectAll().run(), "Ctrl A"],
      ["Find and replace", () => dialog("Find"), "Ctrl H"],
    ],
    View: [
      [flow ? "Print layout" : "Mobile reading layout", () => reflow(!flow)],
      [ruler ? "Hide ruler" : "Show ruler", () => setRuler(!ruler)],
      ["Document outline", () => outlineOpen(!outline)],
      [
        "Fit to width",
        () => {
          reflow(false);
          setZoom("Fit");
        },
      ],
      ["Word count", () => dialog("Count")],
    ],
    Insert: [
      ["Image", image],
      ["Link", link],
      ...table,
      ["Horizontal line", () => chain().setHorizontalRule().run()],
      ["Code block", () => chain().toggleCodeBlock().run()],
      ["Collapsible section", () => chain().setDetails().run()],
      ["Header, footer & page numbers", setup],
      ["Subpage", p.subpage],
    ].filter((a) => !note.parentId || a[0] !== "Subpage") as Action[],
    Format: [
      ...(ed.isActive("image")
        ? [
            ...[25, 50, 75, 100].map((v): Action => [
              "Image width " + v + "%",
              () =>
                chain()
                  .updateAttributes("image", {
                    width: Math.round(((width - 2 * margin) * v) / 100),
                    height: null,
                  })
                  .run(),
            ]),
            ["Remove image", () => chain().deleteSelection().run()] as Action,
          ]
        : []),
      ["Bold", () => chain().toggleBold().run(), "Ctrl B"],
      ["Italic", () => chain().toggleItalic().run(), "Ctrl I"],
      ["Underline", () => chain().toggleUnderline().run(), "Ctrl U"],
      ["Strikethrough", () => chain().toggleStrike().run()],
      ["Quote", () => chain().toggleBlockquote().run()],
      ["Inline code", () => chain().toggleCode().run()],
      ["Clear formatting", () => chain().unsetAllMarks().clearNodes().run()],
    ],
    Tools: [
      ...(note.file || note.link
        ? [["Attachments and reference", () => dialog("Attachments")] as Action]
        : []),
      ["Word count", () => dialog("Count")],
      ["Search notes", () => modal("search"), "Ctrl K"],
      ["Send to Magic Import", p.copy],
      ["Change note icon", () => modal("icon")],
      ["Keyboard shortcuts", () => modal("help")],
    ],
    Table: table,
    Alignment: align.map((v) => [
      v[0].toUpperCase() + v.slice(1),
      () => chain().setTextAlign(v).run(),
    ]),
    "Line spacing": ["1", "1.15", "1.5", "2", "2.5"].map((v) => [
      v,
      () => chain().updateAttributes(para, { spacing: v }).run(),
      String(style.spacing || "1.15") === v ? "✓" : "",
    ]),
  };
  const { from, to } = ed.state.selection;
  const selected = ed.state.doc.textBetween(from, to, " ");
  const fileName = note.title || "Untitled document";

  return (
    <main className="pd-editor" data-flow={flow} data-read={view}>
      <style media="print">{printStyle(paper)}</style>
      <div ref={bar} className="pd-chrome">
        <div className="pd-head">
          {tool("Back to Notes", <ArrowLeft />, p.exit)}
          <button
            className="pd-file"
            title="Browse notes"
            aria-label="Browse notes"
            onClick={p.browse}
          >
            {note.icon || <FileText />}
          </button>
          <div className="pd-titles">
            <div className="pd-first">
              <input
                className="pd-name"
                aria-label="Page title"
                placeholder="Untitled document"
                value={note.title}
                size={Math.max(17, Math.min(58, note.title.length + 3))}
                onChange={(e) => patch({ title: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.nativeEvent.isComposing)
                    ed.commands.focus("start");
                }}
              />
              {tool(
                note.isPinned ? "Unpin" : "Pin",
                <Star fill={note.isPinned ? "#fbbc04" : "none"} />,
                () => patch({ isPinned: !note.isPinned }),
              )}
              {tool("Move to subject", <FolderInput />, () => dialog("Move"))}
              <button
                className="pd-state"
                onClick={p.save}
                title={p.status}
                aria-label={p.status}
              >
                {w.online ? <CloudCheck /> : <CloudOff />}
                <span>{p.status}</span>
              </button>
            </div>
            <div className="pd-menus">
              {["File", "Edit", "View", "Insert", "Format", "Tools"].map((x) =>
                tool(x, x),
              )}
            </div>
          </div>
          <div className="pd-extras">
            {tool("Find and replace", <Search />, () => dialog("Find"))}
            {tool("Page setup", <Settings2 />, setup)}
            <button
              className="pd-mode"
              aria-label={view ? "Switch to editing" : "Switch to viewing"}
              onClick={() => {
                dialog("");
                ed.setEditable(view, false);
                read(!view);
              }}
            >
              {view ? <Eye /> : <Pencil />}
              <span>{view ? "Viewing" : "Editing"}</span>
            </button>
          </div>
        </div>
        <input
          hidden
          ref={upload}
          type="file"
          accept="image/*"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void insertImage(f);
            e.target.value = "";
          }}
        />
        {!view && (
          <div
            className="pd-strip"
            role="toolbar"
            aria-label="Document formatting"
          >
            {tool(
              "Undo",
              <Undo2 />,
              () => chain().undo().run(),
              false,
              !ed.can().undo(),
            )}
            {tool(
              "Redo",
              <Redo2 />,
              () => chain().redo().run(),
              false,
              !ed.can().redo(),
            )}
            {tool("Print", <Printer />, print)}
            <select
              aria-label="Zoom"
              value={flow ? "Mobile" : zoom}
              onChange={(e) => {
                const v = e.target.value;
                reflow(v === "Mobile");
                if (v !== "Mobile") setZoom(v);
              }}
            >
              <option>Fit</option>
              <option>Mobile</option>
              {[50, 75, 90, 100, 110, 125, 150, 175, 200].map((v) => (
                <option key={v} value={v}>
                  {v}%
                </option>
              ))}
            </select>
            {gap}
            <select
              className="pd-style"
              aria-label="Paragraph style"
              value={heading}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (v)
                  chain()
                    .setHeading({ level: v as 1 | 2 | 3 | 4 | 5 | 6 })
                    .run();
                else chain().setParagraph().run();
              }}
            >
              <option value={0}>Normal text</option>
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <option key={n} value={n}>
                  Heading {n}
                </option>
              ))}
            </select>
            {gap}
            <select
              className="pd-font"
              aria-label="Font"
              value={marks.fontFamily || "Arial"}
              onChange={(e) => chain().setFontFamily(e.target.value).run()}
            >
              {fonts.map((x) => (
                <option style={{ fontFamily: x }} key={x}>
                  {x}
                </option>
              ))}
            </select>
            {gap}
            {tool("Decrease font size", <Minus />, () => fontSize(pt - 1))}
            <input
              className="pd-pt"
              aria-label="Font size"
              inputMode="decimal"
              value={sizeText || String(pt)}
              onFocus={(e) => e.target.select()}
              onChange={(e) => setSize(e.target.value || " ")}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.blur();
              }}
              onBlur={() => {
                if (sizeText) fontSize(Number(sizeText));
              }}
            />
            {tool("Increase font size", <Plus />, () => fontSize(pt + 1))}
            {gap}
            {tool(
              "Bold",
              <Bold />,
              () => chain().toggleBold().run(),
              ed.isActive("bold"),
            )}
            {tool(
              "Italic",
              <Italic />,
              () => chain().toggleItalic().run(),
              ed.isActive("italic"),
            )}
            {tool(
              "Underline",
              <Underline />,
              () => chain().toggleUnderline().run(),
              ed.isActive("underline"),
            )}
            {tool(
              "Strikethrough",
              <Strikethrough />,
              () => chain().toggleStrike().run(),
              ed.isActive("strike"),
            )}
            {tool(
              "Text color",
              <Type
                style={{ borderBottom: "3px solid " + (marks.color || "#000") }}
              />,
            )}
            {tool(
              "Highlight",
              <Highlighter
                style={{
                  borderBottom:
                    "3px solid " +
                    (ed.getAttributes("highlight").color || "transparent"),
                }}
              />,
            )}
            {gap}
            {tool("Insert link", <Link2 />, link, ed.isActive("link"))}
            {tool("Insert image", <ImageIcon />, image)}
            {tool("Table", <Table2 />)}
            {gap}
            {tool(
              "Alignment",
              <>
                {icons[activeAlign]}
                <ChevronDown size={12} />
              </>,
            )}
            {tool("Line spacing", <span>↕ ☰</span>)}
            {tool(
              "Checklist",
              <ListChecks />,
              () => chain().toggleTaskList().run(),
              ed.isActive("taskList"),
            )}
            {tool(
              "Bulleted list",
              <List />,
              () => chain().toggleBulletList().run(),
              ed.isActive("bulletList"),
            )}
            {tool(
              "Numbered list",
              <ListOrdered />,
              () => chain().toggleOrderedList().run(),
              ed.isActive("orderedList"),
            )}
            {tool("Decrease indent", <IndentDecrease />, () => indent(-1))}
            {tool("Increase indent", <IndentIncrease />, () => indent(1))}
            {tool("Clear formatting", <RemoveFormatting />, () =>
              chain().unsetAllMarks().clearNodes().run(),
            )}
          </div>
        )}
        {menu && (
          <div
            className="pd-menu"
            style={anchor}
            onMouseDown={(e) => {
              if (!(e.target instanceof HTMLInputElement)) e.preventDefault();
            }}
          >
            {menus[menu] ? (
              menus[menu].map(([name, run, hint]) => (
                <button
                  key={name}
                  onClick={() => {
                    setMenu("");
                    run();
                  }}
                  disabled={view && ["Format", "Insert", "Edit"].includes(menu)}
                >
                  {name}
                  <small>{hint}</small>
                </button>
              ))
            ) : (
              <div className="pd-colors">
                {palette.map((c) => (
                  <button
                    aria-label={c}
                    style={{ background: c }}
                    key={c}
                    onClick={() => {
                      if (menu === "Text color") chain().setColor(c).run();
                      else chain().setHighlight({ color: c }).run();
                      setMenu("");
                    }}
                  />
                ))}
                <button
                  onClick={() => {
                    if (menu === "Text color") chain().unsetColor().run();
                    else chain().unsetHighlight().run();
                    setMenu("");
                  }}
                >
                  Reset
                </button>
              </div>
            )}
          </div>
        )}
      </div>
      {(w.error || p.size >= 850 * 1024) && (
        <button className="pd-alert" onClick={() => w.warn("")}>
          {w.error ||
            "Large note · " +
              Math.ceil(p.size / 1024) +
              " KB. Split this document before it reaches the save limit."}
        </button>
      )}
      {popup === "Find" && (
        <div className="pd-find">
          <input
            type="search"
            aria-label="Find text"
            autoFocus
            placeholder="Find"
            value={query}
            onChange={(e) => {
              find(e.target.value);
              step(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") go(cursor);
            }}
          />
          <small>
            {hits.length
              ? (cursor % hits.length) + 1 + " / " + hits.length
              : "0 results"}
          </small>
          {tool("Previous match", "↑", () => go(cursor - 1))}
          {tool("Next match", "↓", () => go(cursor + 1))}
          {!view && (
            <>
              <input
                aria-label="Replacement text"
                placeholder="Replace with"
                value={replacement}
                onChange={(e) => replace(e.target.value)}
              />
              {tool("Replace", "Replace", () => substitute(false))}
              {tool("Replace all", "All", () => substitute(true))}
            </>
          )}
          {tool("Close find", <X />, () => dialog(""))}
        </div>
      )}
      <div className="pd-desk">
        <div className="pd-outline-toggle">
          {tool(
            "Document outline",
            <PanelLeft />,
            () => outlineOpen(!outline),
            outline,
          )}
        </div>
        {outline && (
          <aside className="pd-outline">
            <strong>Document outline</strong>
            {!headings.length && <p>Add headings to navigate this document.</p>}
            {headings.map((h) => (
              <button
                key={h.pos}
                style={{ paddingLeft: h.level * 12 }}
                onClick={() => {
                  chain().setTextSelection(h.pos).scrollIntoView().run();
                  outlineOpen(false);
                }}
              >
                {h.text || "Untitled heading"}
              </button>
            ))}
            {p.parent && (
              <button onClick={() => p.open(p.parent!.id)}>
                ↑ {p.parent.title || "Parent"}
              </button>
            )}
            {p.kids.map((k) => (
              <button key={k.id} onClick={() => p.open(k.id)}>
                ↳ {k.title || "Untitled"}
              </button>
            ))}
          </aside>
        )}
        <div
          ref={pane}
          className="pd-pane"
          onScroll={(e) =>
            position(
              1 +
                Math.floor(
                  (e.currentTarget.scrollTop + 80) / ((height + 20) * scale),
                ),
            )
          }
        >
          <div className="pd-zoom" style={flow ? {} : { width, zoom: scale }}>
            {ruler && !flow && (
              <div className="pd-ruler" aria-hidden="true">
                <div style={{ marginInline: margin }}>
                  {Array.from(
                    { length: Math.floor((width - margin * 2) / 96) },
                    (_, i) => (
                      <span key={i} style={{ left: (i + 1) * 96 }}>
                        {i + 1}
                      </span>
                    ),
                  )}
                </div>
              </div>
            )}
            <EditorContent editor={ed} />
          </div>
        </div>
      </div>
      <footer className="pd-bottom">
        <button
          aria-label={flow ? "Show paper" : "Show mobile layout"}
          onClick={() => {
            reflow(!flow);
            setZoom("Fit");
          }}
        >
          {paper.size} · {flow ? "Mobile" : Math.round(scale * 100) + "%"}
        </button>
        {!flow && (
          <span>
            Page {Math.min(page, pages)} of {pages}
          </span>
        )}
        <button onClick={() => dialog("Count")}>{note.wordCount} words</button>
        <button onClick={p.browse}>
          {w.subjects.find((s) => s.id === note.subjectId)?.name || "Notes"}
        </button>
      </footer>
      {popup === "Page setup" && (
        <Setup
          paper={paper}
          apply={(v) => patch({ paper: v })}
          close={() => dialog("")}
        />
      )}
      {popup && popup !== "Page setup" && popup !== "Find" && (
        <Modal
          title={
            popup === "Move"
              ? "Move to subject"
              : popup === "Count"
                ? "Word count"
                : popup
          }
          close={() => dialog("")}
        >
          {popup === "Move" && (
            <div className="pd-folders">
              {w.subjects.map((s) => (
                <button
                  key={s.id}
                  disabled={w.busy}
                  onClick={async () => {
                    if (
                      s.id === note.subjectId ||
                      (await w.organize(note, "move", s.id))
                    )
                      dialog("");
                  }}
                >
                  {s.icon} {s.name} {s.id === note.subjectId && <Check />}
                </button>
              ))}
              {w.error && <p>{w.error}</p>}
            </div>
          )}
          {popup === "Count" && (
            <>
              <p>
                {note.wordCount} words · {ed.getText().length} characters
              </p>
              <p>{selected.match(/\S+/g)?.length || 0} words selected</p>
              <p>{Math.ceil(p.size / 1024)} KB saved document size</p>
            </>
          )}{" "}
          {popup === "Attachments" && (
            <>
              {note.link && /^https?:\/\//i.test(note.link) && (
                <a href={note.link} target="_blank" rel="noreferrer">
                  Open reference
                </a>
              )}
              {note.file && (
                <a href={note.file.url} download={note.file.name}>
                  Download {note.file.name}
                </a>
              )}
            </>
          )}
          {popup === "Link" && (
            <form
              className="pd-form"
              onSubmit={(e) => {
                e.preventDefault();
                const url = String(
                  new FormData(e.currentTarget).get("url"),
                ).trim();
                if (!url) chain().extendMarkRange("link").unsetLink().run();
                else if (ed.state.selection.empty && !ed.isActive("link"))
                  chain()
                    .insertContent({
                      type: "text",
                      text: url,
                      marks: [{ type: "link", attrs: { href: url } }],
                    })
                    .run();
                else
                  chain().extendMarkRange("link").setLink({ href: url }).run();
                dialog("");
              }}
            >
              <input
                aria-label="Link URL"
                type="url"
                pattern="https?://.+"
                name="url"
                placeholder="https://example.com"
                defaultValue={ed.getAttributes("link").href || ""}
              />
              <p>Clear the URL to remove the link.</p>
              <button className="pd-primary">Apply</button>
            </form>
          )}
          {popup === "Table" && (
            <form
              className="pd-form"
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                chain()
                  .insertTable({
                    rows: Number(f.get("rows")),
                    cols: Number(f.get("columns")),
                    withHeaderRow: true,
                  })
                  .run();
                dialog("");
              }}
            >
              <label>
                Rows
                <input
                  name="rows"
                  type="number"
                  required
                  min={1}
                  max={50}
                  defaultValue={3}
                />
              </label>
              <label>
                Columns
                <input
                  name="columns"
                  type="number"
                  required
                  min={1}
                  max={12}
                  defaultValue={3}
                />
              </label>
              <button className="pd-primary">Insert table</button>
            </form>
          )}
        </Modal>
      )}
    </main>
  );
}
