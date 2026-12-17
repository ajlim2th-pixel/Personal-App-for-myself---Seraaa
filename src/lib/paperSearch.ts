import { Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type { Node as PMNode } from "@tiptap/pm/model";
export function matches(doc: PMNode, query: string) {
  const found: { from: number; to: number }[] = [];
  if (!query) return found;
  const pattern = new RegExp(
    query.replace(/[.*+?^$(){}|[\]\\]/g, "\\$&"),
    "giu",
  );
  doc.descendants((n, pos) => {
    if (!n.isTextblock) return;
    const text = n.textBetween(0, n.content.size, "", "\uFFFC");
    for (const m of text.matchAll(pattern)) {
      const from = pos + 1 + m.index;
      found.push({ from, to: from + m[0].length });
    }
  });
  return found;
}
export const searchKey = new PluginKey<{ query: string; cursor: number }>(
  "paper-search",
);
export const SearchMarks = Extension.create({
  name: "paperSearch",
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: searchKey,
        state: {
          init: () => ({ query: "", cursor: 0 }),
          apply: (tr, previous) => tr.getMeta(searchKey) ?? previous,
        },
        props: {
          decorations(state) {
            const active = searchKey.getState(state);
            if (!active?.query) return null;
            const found = matches(state.doc, active.query);
            return DecorationSet.create(
              state.doc,
              found.map((h, i) =>
                Decoration.inline(h.from, h.to, {
                  class:
                    i === active.cursor % found.length
                      ? "pd-current"
                      : "pd-match",
                }),
              ),
            );
          },
        },
      }),
    ];
  },
});
