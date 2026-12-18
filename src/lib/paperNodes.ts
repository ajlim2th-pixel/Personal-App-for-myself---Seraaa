import { Node as TipNode, type JSONContent } from "@tiptap/core";
import katex from "katex";
import { createLowlight, common } from "lowlight";
import CodeBlockLowlight from "@tiptap/extension-code-block-lowlight";
export const Code = CodeBlockLowlight.configure({
  lowlight: createLowlight(common),
});
export const Equation = TipNode.create({
  name: "equation",
  inline: true,
  group: "inline",
  atom: true,
  addAttributes() {
    return { latex: { default: "" }, display: { default: false } };
  },
  renderHTML({ node }) {
    const el = document.createElement("span");
    el.setAttribute("data-equation", node.attrs.latex);
    el.setAttribute("aria-label", node.attrs.latex);
    el.className = "paper-math";
    katex.render(node.attrs.latex, el, {
      throwOnError: false,
      trust: false,
      maxSize: 10,
      maxExpand: 300,
      displayMode: node.attrs.display,
    });
    return el;
  },
  renderText({ node }) {
    return node.attrs.latex;
  },
  renderMarkdown(node) {
    const delim = node.attrs?.display ? "$$" : "$";
    return delim + (node.attrs?.latex || "") + delim;
  },
});
export const PageBreak = TipNode.create({
  name: "paperBreak",
  group: "block",
  atom: true,
  renderHTML() {
    return ["hr", { class: "paper-break", style: "break-after:page" }];
  },
  renderMarkdown() {
    return "\n---\n";
  },
});
export function forMarkdown(n: JSONContent): JSONContent {
  if (n.type === "details")
    return {
      type: "blockquote",
      content: [
        { type: "paragraph", content: n.content?.[0]?.content || [] },
        ...(n.content?.[1]?.content || []).map(forMarkdown),
      ],
    };
  return n.content ? { ...n, content: n.content.map(forMarkdown) } : n;
}
