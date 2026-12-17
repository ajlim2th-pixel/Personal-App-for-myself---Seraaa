"use client";

import {
  memo,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import {
  block,
  convert,
  indents,
  kinds,
  lists,
  markdown,
  numbers,
  uid,
  type Block,
  type Kind,
  type Note,
} from "@/types/notes";

const types = Object.keys(kinds) as Kind[];
const languages = [
  "cpp",
  "python",
  "java",
  "ts",
  "js",
  "html",
  "kotlin",
  "bash",
];
const triggers: Record<string, Kind> = {
  "#": "h1",
  "##": "h2",
  "###": "h3",
  "-": "bullet",
  "*": "bullet",
  "1.": "numbered",
  "[]": "todo",
  "[ ]": "todo",
  ">": "quote",
  "---": "divider",
  "```": "code",
};
const wrap = { b: "**", i: "*", e: "`", s: "~~" };
type Mark = keyof typeof wrap;
type Area = HTMLTextAreaElement;
type Press = Pick<
  KeyboardEvent<Area>,
  | "key"
  | "keyCode"
  | "ctrlKey"
  | "metaKey"
  | "altKey"
  | "shiftKey"
  | "preventDefault"
> & { currentTarget: Area; nativeEvent: { isComposing: boolean } };
type FieldProps = {
  id: string;
  label: string;
  value: string;
  code?: boolean;
  edit: (v: string) => void;
  focus: (a: Area) => void;
  press: (e: Press) => void;
};

const Preview = memo(function Preview({ value }: { value: string }) {
  return (
    <div aria-hidden="true" className="nb-preview">
      {value
        .split(/(`[^`\n]+`|\*\*[^*\n]+\*\*|~~[^~\n]+~~|\*[^*\n]+\*)/g)
        .map((part, i) => {
          if (i % 2 === 0) return part;
          if (part.startsWith("`"))
            return <code key={i}>{part.slice(1, -1)}</code>;
          if (part.startsWith("~~")) return <s key={i}>{part.slice(2, -2)}</s>;
          if (part.startsWith("**"))
            return <strong key={i}>{part.slice(2, -2)}</strong>;
          return <em key={i}>{part.slice(1, -1)}</em>;
        })}
    </div>
  );
});

function Field({ id, label, value, code, edit, focus, press }: FieldProps) {
  const ref = useRef<Area>(null);
  const soft = useRef(false);
  // Some software keyboards send beforeinput without an Enter keydown.
  useLayoutEffect(() => {
    const el = ref.current!;
    function line(e: InputEvent) {
      if (
        soft.current ||
        e.inputType !== "insertLineBreak" ||
        e.isComposing ||
        !e.cancelable
      )
        return;
      press({
        currentTarget: el,
        nativeEvent: e,
        key: "Enter",
        keyCode: 13,
        ctrlKey: false,
        metaKey: false,
        altKey: false,
        shiftKey: false,
        preventDefault: () => e.preventDefault(),
      });
    }
    el.addEventListener("beforeinput", line);
    return () => el.removeEventListener("beforeinput", line);
  }, [press]);
  useLayoutEffect(() => {
    const el = ref.current!;
    function fit() {
      el.style.height = "0px";
      el.style.height = el.scrollHeight + "px";
    }
    fit();
    let width = el.clientWidth;
    const observer = new ResizeObserver(() => {
      if (width !== el.clientWidth) {
        width = el.clientWidth;
        fit();
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [value]);
  return (
    <div className="nb-field">
      <textarea
        ref={ref}
        data-field={id}
        aria-label={label}
        rows={1}
        placeholder={label}
        value={value}
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={!code}
        onFocus={(e) => focus(e.currentTarget)}
        onChange={(e) => edit(e.currentTarget.value)}
        onKeyDown={(e) => {
          soft.current = e.shiftKey && e.key === "Enter";
          press(e);
        }}
        onKeyUp={() => {
          soft.current = false;
        }}
      />
      {!code && value && <Preview value={value} />}
    </div>
  );
}

// Measure the caret's visual line, including automatic wrapping.
function edge(a: Area, up: boolean) {
  const style = getComputedStyle(a),
    mirror = document.createElement("div");
  Object.assign(mirror.style, {
    position: "fixed",
    top: "0",
    left: "-200vw",
    visibility: "hidden",
    width: a.clientWidth + "px",
    whiteSpace: "pre-wrap",
    overflowWrap: "break-word",
    font: style.font,
    lineHeight: style.lineHeight,
    letterSpacing: style.letterSpacing,
    tabSize: style.tabSize,
  });
  const marker = document.createElement("span");
  marker.textContent = "\u200b";
  mirror.append(
    a.value.slice(0, a.selectionStart),
    marker,
    a.value.slice(a.selectionStart) + "\u200b",
  );
  document.body.append(mirror);
  const h = parseFloat(style.lineHeight);
  const atEdge = up
    ? marker.offsetTop < h / 2
    : marker.offsetTop + 1.5 * h > mirror.offsetHeight;
  mirror.remove();
  return atEdge;
}

type Props = {
  note: Note;
  change: (n: Note) => void;
  notify: (s: string) => void;
};
export default function NotionBlockEditor({ note, change, notify }: Props) {
  const blocks = note.blocks;
  const order = numbers(blocks);
  const [active, select] = useState(blocks[0].id);
  const [menu, setMenu] = useState<{
    id: string;
    start: number;
    end: number;
    q: string;
    index: number;
  } | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const last = useRef<Area | null>(null);
  const jump = useRef<{ id: string; start: number; end: number } | null>(null);
  const past = useRef<Block[][]>([]),
    future = useRef<Block[][]>([]);
  const previous = useRef(blocks);
  const current = blocks.find((b) => b.id === active) || blocks[0];
  const choices = types.filter(
    (k) => !menu || (k + " " + kinds[k]).toLowerCase().includes(menu.q),
  );
  function aim(id: string, start = Infinity, end = start) {
    jump.current = { id, start, end };
  }
  useLayoutEffect(() => {
    if (previous.current !== blocks) {
      const stable = (list: Block[]) =>
        JSON.stringify(list, (_, v) =>
          v && typeof v === "object" && !Array.isArray(v)
            ? Object.fromEntries(
                Object.entries(v).sort(([a], [b]) => a.localeCompare(b)),
              )
            : v,
        );
      if (stable(previous.current) !== stable(blocks)) {
        past.current = [];
        future.current = [];
      }
      previous.current = blocks;
    }
    const j = jump.current;
    if (!j) return;
    jump.current = null;
    const el = Array.from(
      root.current!.querySelectorAll<HTMLElement>("[data-field]"),
    ).find((e) => e.dataset.field === j.id);
    if (!el) return;
    el.focus({ preventScroll: true });
    if (el instanceof HTMLTextAreaElement) {
      const len = el.value.length;
      el.setSelectionRange(Math.min(len, j.start), Math.min(len, j.end));
    }
    el.scrollIntoView({ block: "nearest" });
  });
  useLayoutEffect(() => {
    if (menu) last.current?.scrollIntoView({ block: "nearest" });
    if (menu)
      root.current
        ?.querySelector<HTMLElement>('[role="option"][aria-selected="true"]')
        ?.scrollIntoView({ block: "nearest" });
  }, [menu]);

  function commit(next: Block[], history = true) {
    if (history) {
      past.current.push(blocks);
      if (past.current.length > 50) past.current.shift();
      future.current = [];
    }
    previous.current = next;
    change({ ...note, blocks: next });
  }
  function restore(redo: boolean) {
    const next = (redo ? future : past).current.pop();
    if (!next) return;
    (redo ? past : future).current.push(blocks);
    const id = next.find((b) => b.id === active)?.id || next.at(-1)!.id;
    setMenu(null);
    select(id);
    aim(id);
    commit(next, false);
  }
  function replace(b: Block, ...items: Block[]) {
    const i = blocks.indexOf(b);
    commit([...blocks.slice(0, i), ...items, ...blocks.slice(i + 1)]);
  }
  function patch(b: Block, data: Partial<Block>) {
    replace(b, { ...b, ...data });
  }
  function add(b: Block, next = block()) {
    setMenu(null);
    select(next.id);
    aim(next.id, 0);
    replace(b, b, next);
  }
  function remove(b: Block) {
    const i = blocks.indexOf(b);
    const next =
      blocks.length === 1 ? [block()] : blocks.filter((x) => x !== b);
    const id = next[Math.max(0, i - 1)].id;
    setMenu(null);
    select(id);
    aim(id);
    commit(next);
  }
  function move(b: Block, d: number) {
    const next = blocks.slice(),
      i = next.indexOf(b);
    if (!next[i + d]) return;
    next.splice(i, 1);
    next.splice(i + d, 0, b);
    setMenu(null);
    aim(b.id);
    commit(next);
  }
  function indent(b: Block, d: number) {
    if (!indents.includes(b.type)) return;
    const pos = last.current?.selectionStart;
    aim(b.id, pos);
    patch(b, { indent: Math.min(3, Math.max(0, b.indent + d)) });
  }
  function turn(b: Block, type: Kind, text?: string) {
    setMenu(null);
    if (type === b.type && text === undefined) return;
    const content =
      text ??
      (b.type === "table"
        ? markdown({ ...note, blocks: [b] }, false)
        : [b.text, b.body].filter(Boolean).join("\n"));
    const next = convert({ ...b, text: content }, type);
    if (type === "divider") {
      const after = block();
      select(after.id);
      aim(after.id);
      replace(
        b,
        ...(content ? [{ ...block(), text: content }] : []),
        next,
        after,
      );
    } else {
      select(b.id);
      aim(b.id);
      replace(b, next);
    }
  }
  function apply(b: Block, k: Kind) {
    if (menu) turn(b, k, b.text.slice(0, menu.start) + b.text.slice(menu.end));
  }
  function toggle(b: Block) {
    if (b.type === "todo") patch(b, { checked: !b.checked });
    else if (b.type === "toggle") patch(b, { open: !b.open });
    else add(b);
  }
  function format(mark: Mark) {
    const a = last.current;
    if (
      !a?.isConnected ||
      !a.dataset.field ||
      a.dataset.field.split(":")[0] !== current.id
    )
      return;
    const { selectionStart: s, selectionEnd: e, value: v } = a;
    const tag = wrap[mark],
      value = v.slice(0, s) + tag + v.slice(s, e) + tag + v.slice(e);
    const id = a.dataset.field;
    aim(id, s + tag.length, e + tag.length);
    setMenu(null);
    const [key, r, c] = id.split(":");
    const b = blocks.find((x) => x.id === key);
    if (!b) return;
    if (b.type === "table" && r === undefined) cell(b, 0, 0, value);
    else if (r === "body") patch(b, { body: value });
    else if (r !== undefined) cell(b, +r, +c, value);
    else patch(b, { text: value });
  }
  function cell(b: Block, r: number, c: number, value: string) {
    patch(b, {
      rows: b.rows!.map((row, i) =>
        i === r
          ? { cells: row.cells.map((x, j) => (j === c ? value : x)) }
          : row,
      ),
    });
  }

  function key(e: Press, b: Block, main: boolean) {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    const a = e.currentTarget,
      k = e.key,
      s = a.selectionStart,
      end = a.selectionEnd;
    if (e.ctrlKey || e.metaKey) {
      const ch = k.toLowerCase();
      if (k === "Enter") {
        e.preventDefault();
        setMenu(null);
        toggle(b);
      } else if (ch === "z") {
        e.preventDefault();
        restore(e.shiftKey);
      } else if (["b", "i", "e"].includes(ch) || (e.shiftKey && ch === "s")) {
        e.preventDefault();
        format(ch as Mark);
      }
      return;
    }
    if (e.altKey) return;
    if (main && menu?.id === b.id) {
      if (k === "Escape") {
        e.preventDefault();
        setMenu(null);
        return;
      }
      if (k === "ArrowDown" || k === "ArrowUp") {
        e.preventDefault();
        if (choices.length)
          setMenu({
            ...menu,
            index:
              (menu.index + (k === "ArrowDown" ? 1 : -1) + choices.length) %
              choices.length,
          });
        return;
      }
      if (k === "Enter" && !e.shiftKey && choices[menu.index]) {
        e.preventDefault();
        apply(b, choices[menu.index]);
        return;
      }
      if (["ArrowLeft", "ArrowRight", "Home", "End", "Tab"].includes(k))
        setMenu(null);
    }
    if (main && k === "Tab" && indents.includes(b.type)) {
      e.preventDefault();
      indent(b, e.shiftKey ? -1 : 1);
      return;
    }
    if (e.shiftKey) return;
    if (
      (k === "ArrowUp" || k === "ArrowDown") &&
      s === end &&
      !menu &&
      edge(a, k === "ArrowUp")
    ) {
      const fields = Array.from(
        root.current!.querySelectorAll<HTMLElement>("[data-field]"),
      );
      const target = fields[fields.indexOf(a) + (k === "ArrowUp" ? -1 : 1)];
      if (target) {
        e.preventDefault();
        target.focus();
        if (target instanceof HTMLTextAreaElement) {
          const p = k === "ArrowUp" ? target.value.length : 0;
          target.setSelectionRange(p, p);
        }
      }
      return;
    }
    if (!main) return;
    if (
      (k === " " || k === "Enter") &&
      s === end &&
      s === b.text.length &&
      b.type === "paragraph" &&
      Object.hasOwn(triggers, b.text)
    ) {
      e.preventDefault();
      turn(b, triggers[b.text], "");
      return;
    }
    if (k === "Backspace" && !b.text) {
      e.preventDefault();
      if (b.type !== "paragraph") turn(b, "paragraph");
      else remove(b);
      return;
    }
    if (k === "Enter" && b.type !== "code") {
      e.preventDefault();
      setMenu(null);
      const list = lists.includes(b.type);
      if (list && !b.text.trim()) {
        turn(b, "paragraph", "");
        return;
      }
      const next = block(list ? b.type : "paragraph", b.text.slice(end));
      if (list) next.indent = b.indent;
      aim(next.id, 0);
      select(next.id);
      replace(b, { ...b, text: b.text.slice(0, s) }, next);
    }
  }

  function field(
    b: Block,
    id: string,
    value: string,
    label: string,
    write: (v: string) => void,
  ) {
    const main = id === b.id && b.type !== "table",
      code = b.type === "code";
    return (
      <Field
        id={id}
        label={label}
        value={value}
        code={code}
        focus={(a) => {
          last.current = a;
          select(b.id);
          setMenu((m) => (m?.id === id ? m : null));
        }}
        press={(e) => key(e, b, main)}
        edit={(v) => {
          if (
            main &&
            b.type === "paragraph" &&
            v.endsWith(" ") &&
            Object.hasOwn(triggers, v.slice(0, -1))
          ) {
            turn(b, triggers[v.slice(0, -1)], "");
            return;
          }
          const end = last.current?.selectionStart ?? v.length;
          const m =
            main && !code ? /(?:^|\s)\/([\w-]*)$/.exec(v.slice(0, end)) : null;
          setMenu(
            m
              ? {
                  id,
                  start: end - m[1].length - 1,
                  end,
                  q: m[1].toLowerCase(),
                  index: 0,
                }
              : null,
          );
          write(v);
        }}
      />
    );
  }

  function table(b: Block) {
    const rows = b.rows!,
      width = rows[0].cells.length;
    return (
      <div className="nb-table">
        <table>
          <tbody>
            {rows.map((row, r) => (
              <tr key={r}>
                {row.cells.map((v, c) => (
                  <td key={c}>
                    {field(
                      b,
                      !r && !c ? b.id : b.id + ":" + r + ":" + c,
                      v,
                      "Cell " + (r + 1) + ", " + (c + 1),
                      (x) => cell(b, r, c, x),
                    )}
                  </td>
                ))}
                <td>
                  <button
                    disabled={rows.length === 1}
                    aria-label={"Delete row " + (r + 1)}
                    onClick={() =>
                      patch(b, { rows: rows.filter((_, i) => i !== r) })
                    }
                  >
                    − Row
                  </button>
                </td>
              </tr>
            ))}
            <tr>
              {rows[0].cells.map((_, c) => (
                <td key={c}>
                  <button
                    disabled={width === 1}
                    aria-label={"Delete column " + (c + 1)}
                    onClick={() =>
                      patch(b, {
                        rows: rows.map((row) => ({
                          cells: row.cells.filter((_, i) => i !== c),
                        })),
                      })
                    }
                  >
                    − Column
                  </button>
                </td>
              ))}
            </tr>
          </tbody>
        </table>
        <button
          onClick={() =>
            patch(b, {
              rows: [...rows, { cells: Array<string>(width).fill("") }],
            })
          }
        >
          + Row
        </button>
        <button
          onClick={() =>
            patch(b, {
              rows: rows.map((row) => ({ cells: [...row.cells, ""] })),
            })
          }
        >
          + Column
        </button>
      </div>
    );
  }
  return (
    <div ref={root} className="nb-editor">
      {blocks.map((b, i) => (
        <section
          className="nb-block"
          key={b.id}
          data-kind={b.type}
          style={{ marginInlineStart: b.indent * 16 }}
          onFocus={() => select(b.id)}
          onPointerDown={() => {
            select(b.id);
            if (menu?.id !== b.id) setMenu(null);
          }}
        >
          <div className="nb-line">
            {b.type === "bullet" && <span>•</span>}
            {b.type === "numbered" && <span>{order[i]}.</span>}
            {b.type === "todo" && (
              <button
                aria-label="Check item"
                aria-pressed={!!b.checked}
                onClick={() => toggle(b)}
              >
                {b.checked ? "☑" : "☐"}
              </button>
            )}
            {b.type === "toggle" && (
              <button
                aria-label="Reveal answer"
                aria-expanded={!!b.open}
                onClick={() => toggle(b)}
              >
                {b.open ? "▾" : "▸"}
              </button>
            )}
            {b.type === "callout" && (
              <input
                className="nb-icon"
                aria-label="Callout icon"
                value={b.icon || ""}
                onChange={(e) => patch(b, { icon: e.target.value })}
              />
            )}
            <div className="nb-content" data-done={!!b.checked}>
              {b.type === "code" && (
                <div className="nb-row">
                  <select
                    aria-label="Code language"
                    value={b.language}
                    onChange={(e) => patch(b, { language: e.target.value })}
                  >
                    {languages.map((l) => (
                      <option key={l}>{l}</option>
                    ))}
                  </select>
                  <button
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(b.text);
                        notify("Code copied");
                      } catch {
                        notify("Clipboard access blocked");
                      }
                    }}
                  >
                    Copy
                  </button>
                </div>
              )}
              {b.type === "divider" ? (
                <button
                  className="nb-rule"
                  data-field={b.id}
                  aria-label="Divider"
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      add(b);
                    }
                    if (e.key === "Backspace") {
                      e.preventDefault();
                      turn(b, "paragraph");
                    }
                  }}
                >
                  <hr />
                </button>
              ) : b.type === "table" ? (
                table(b)
              ) : (
                field(
                  b,
                  b.id,
                  b.text,
                  b.type === "paragraph" ? "Type / for blocks" : kinds[b.type],
                  (v) => patch(b, { text: v }),
                )
              )}
              {b.type === "toggle" &&
                b.open &&
                field(b, b.id + ":body", b.body || "", "Answer or notes", (v) =>
                  patch(b, { body: v }),
                )}
            </div>
          </div>
          {menu?.id === b.id && (
            <div
              className="nb-menu"
              role="listbox"
              aria-label="Insert block"
              onMouseDown={(e) => e.preventDefault()}
            >
              {!choices.length && <p>No matching blocks</p>}
              {choices.map((k, j) => (
                <button
                  role="option"
                  key={k}
                  aria-selected={menu.index === j}
                  onClick={() => apply(b, k)}
                >
                  {kinds[k]} <small>/{k}</small>
                </button>
              ))}
            </div>
          )}
          {current === b && (
            <div className="nb-row nb-actions">
              <button onClick={() => add(b)}>+ Below</button>
              <select
                aria-label="Turn into"
                value=""
                onChange={(e) => turn(b, e.target.value as Kind)}
              >
                <option value="" disabled>
                  Turn into
                </option>
                {types.map((k) => (
                  <option value={k} key={k}>
                    {kinds[k]}
                  </option>
                ))}
              </select>
              <button
                aria-label="Move up"
                disabled={!i}
                onClick={() => move(b, -1)}
              >
                ↑
              </button>
              <button
                aria-label="Move down"
                disabled={i === blocks.length - 1}
                onClick={() => move(b, 1)}
              >
                ↓
              </button>
              <button onClick={() => add(b, { ...b, id: uid() })}>
                Duplicate
              </button>
              <button onClick={() => remove(b)}>Delete</button>
            </div>
          )}
        </section>
      ))}
      <div
        className="nb-row nb-tools"
        role="toolbar"
        aria-label="Formatting"
        onMouseDown={(e) => e.preventDefault()}
      >
        {(["b", "i", "e", "s"] as const).map((m, i) => (
          <button key={m} onClick={() => format(m)}>
            {["Bold", "Italic", "Code", "Strike"][i]}
          </button>
        ))}
        <button onClick={() => turn(current, "todo")}>Checklist</button>
        <button
          disabled={!indents.includes(current.type)}
          onClick={() => indent(current, 1)}
        >
          Indent
        </button>
        <button
          disabled={!indents.includes(current.type)}
          onClick={() => indent(current, -1)}
        >
          Outdent
        </button>
        <button onClick={() => add(current)}>+ Block</button>
        <button onClick={() => restore(false)}>Undo</button>
        <button onClick={() => restore(true)}>Redo</button>
      </div>
    </div>
  );
}
