"use client";
import { useState } from "react";
import { DOMSerializer } from "@tiptap/pm/model";
import type { Editor, JSONContent } from "@tiptap/core";
import type { Note, PaperSettings } from "@/types/notes";
import { downloadFile } from "./NotebookTools";
import { Modal } from "./NotesSidebar";
import { forMarkdown } from "@/lib/paperNodes";
import { printStyle } from "@/lib/paper";

export function PaperExport({
  ed,
  note,
  paper,
  close,
  format,
  course,
}: {
  ed: Editor;
  note: Note;
  paper: PaperSettings;
  close: () => void;
  format: string;
  course: string;
}) {
  const [policy, choose] = useState("Full notes"),
    [name, title] = useState(note.title || "Untitled"),
    [error, msg] = useState(""),
    [working, busy] = useState(false);
  const doc = structuredClone(ed.getJSON());
  let hidden = 0,
    omitted = 0,
    images = 0,
    headings = 0,
    unsupported = 0;
  const media: Record<string, Uint8Array> = {};
  function visit(n: JSONContent) {
    if (n.type === "details") {
      const open = !!n.attrs?.open;
      if (!open) hidden++;
      if (policy === "Questions only" || (policy === "Current view" && !open)) {
        omitted++;
        n.type = "paragraph";
        n.content = n.content?.[0]?.content || [];
        delete n.attrs;
      } else n.attrs = { open: true };
    }
    if (n.type === "heading") headings++;
    if (n.type === "image" && n.attrs) {
      images++;
      const m = /^data:image\/(png|jpeg|webp);base64,(.+)$/.exec(
        n.attrs.src || "",
      );
      if (!m) unsupported++;
      else if (format === "Markdown") {
        const path = "media/image-" + images + "." + m[1];
        media[path] = Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0));
        n.attrs = { alt: n.attrs.alt || "Figure " + images, src: path };
      }
    }
    n.content?.forEach(visit);
  }
  visit(doc);
  const node = ed.schema.nodeFromJSON(doc);
  async function run() {
    busy(true);
    msg("");
    try {
      if (format === "Word") {
        const { exportWord } = await import("@/lib/exportWord");
        await exportWord(doc, paper, name);
      } else if (format === "PDF") {
        const frame = document.createElement("iframe");
        frame.style.cssText =
          "position:fixed;left:-200vw;width:900px;height:1000px";
        document.body.appendChild(frame);
        const win = frame.contentWindow!,
          d = win.document;
        d.title = name;
        const style = d.createElement("style");
        style.textContent =
          printStyle(paper) +
          " body{font:11pt/1.5 Arial;overflow-wrap:anywhere}img{max-width:100%;height:auto}table{border-collapse:collapse;width:100%}td,th{border:1px solid;padding:6px}pre{white-space:pre-wrap}h1,h2,h3{break-after:avoid}summary{font-weight:bold}";
        d.head.append(style);
        document
          .querySelectorAll('link[rel="stylesheet"]')
          .forEach((x) => d.head.prepend(x.cloneNode(true)));
        style.textContent +=
          "body{background:white!important;color:black!important}";
        d.body.append(
          DOMSerializer.fromSchema(ed.schema).serializeFragment(node.content, {
            document: d,
          }),
        );
        d.querySelectorAll("details").forEach((x) => (x.open = true));
        await Promise.allSettled(Array.from(d.images, (x) => x.decode()));
        win.onafterprint = () => setTimeout(() => frame.remove(), 1000);
        win.focus();
        win.print();
        setTimeout(() => frame.remove(), 120000);
      } else {
        const { zipSync, strToU8 } = await import("fflate");
        const content = ed.markdown!.serialize(forMarkdown(doc));
        downloadFile(
          zipSync({ ...media, "document.md": strToU8(content) }).slice().buffer,
          name + ".zip",
        );
      }
      close();
    } catch {
      msg("Could not export. Try another format or download the original.");
    } finally {
      busy(false);
    }
  }
  return (
    <Modal title={"Export · " + format} close={close}>
      <label>
        File name
        <input value={name} onChange={(e) => title(e.target.value)} />
      </label>
      <button
        onClick={() => title(course + " - " + (note.title || "Assignment"))}
      >
        Use course name
      </button>
      <select
        aria-label="Include answers"
        value={policy}
        onChange={(e) => choose(e.target.value)}
      >
        {["Full notes", "Questions only", "Current view"].map((x) => (
          <option key={x}>{x}</option>
        ))}
      </select>
      <p>
        {paper.size} · {images} images · {hidden} collapsed · {omitted} answers
        omitted
      </p>
      {!headings && <p>No headings found.</p>}
      {!!unsupported && (
        <p>{unsupported} external images may be unavailable.</p>
      )}
      <p>
        Only this page. Subpages and separate attachments are excluded. Review
        the content before sharing a copy.
      </p>
      <pre className="max-h-48 overflow-auto whitespace-pre-wrap">
        {node.textBetween(0, node.content.size, "\n", "[Image]")}
      </pre>
      <button disabled={working || !name.trim()} onClick={run}>
        {working
          ? "Preparing…"
          : format === "PDF"
            ? "Print / Save PDF"
            : "Download " + format + (format === "Markdown" ? " ZIP" : "")}
      </button>
      <p role="alert">{error}</p>
    </Modal>
  );
}
