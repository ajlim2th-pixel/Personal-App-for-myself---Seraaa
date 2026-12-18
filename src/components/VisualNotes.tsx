"use client";
import { useState, useEffect, useRef, lazy, Suspense } from "react";
import type { Editor } from "@tiptap/core";
const Preview = lazy(() => import("./NotePreview"));
type Props = { ed: Editor; close: () => void };
export function Formula({ ed, close }: Props) {
  const attrs = ed.getAttributes("equation");
  const [display, mode] = useState(!!attrs.display);
  const [lang, choose] = useState("LaTeX"),
    [value, edit] = useState<string>(
      attrs.latex ||
        ed.state.doc.textBetween(
          ed.state.selection.from,
          ed.state.selection.to,
          "\n",
        ),
    );
  const code = lang !== "LaTeX";
  const raw = code
    ? "\x60\x60\x60" + lang + "\n" + value + "\n\x60\x60\x60"
    : "$" + value + "$";
  return (
    <>
      <select
        aria-label="Language"
        value={lang}
        onChange={(e) => choose(e.target.value)}
      >
        {[
          "LaTeX",
          "cpp",
          "python",
          "java",
          "ts",
          "js",
          "html",
          "kotlin",
          "bash",
        ].map((x) => (
          <option key={x}>{x}</option>
        ))}
      </select>
      {!code &&
        [
          "\\frac{}{}",
          "\\sqrt{}",
          "\\pi",
          "\\sum",
          "\\int",
          "^{2}",
          "\\boxed{}",
        ].map((x) => (
          <button key={x} onClick={() => edit(value + x)}>
            {x}
          </button>
        ))}
      {!code && (
        <button onClick={() => mode(!display)}>
          {display ? "Display equation" : "Inline equation"}
        </button>
      )}
      <textarea
        aria-label="Source"
        rows={5}
        value={value}
        onChange={(e) => edit(e.target.value)}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
      />
      <div className="overflow-auto max-h-52">
        <Suspense fallback="Previewing…">
          <Preview text={raw} />
        </Suspense>
      </div>
      <button onClick={() => navigator.clipboard.writeText(value)}>
        Copy source
      </button>
      <button
        disabled={!value.trim()}
        onClick={() => {
          ed.chain()
            .focus()
            .insertContent(
              code
                ? {
                    type: "codeBlock",
                    attrs: { language: lang },
                    content: [{ type: "text", text: value }],
                  }
                : { type: "equation", attrs: { latex: value, display } },
            )
            .run();
          close();
        }}
      >
        Insert into paper
      </button>
    </>
  );
}
type Stroke = { color: string; points: [number, number][] };
export function Sketch({ ed, close }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [lines, set] = useState<Stroke[]>(() =>
      JSON.parse(ed.getAttributes("image").strokes || "[]"),
    ),
    [pen, color] = useState("#142c26"),
    [grid, toggle] = useState(true),
    [caption, label] = useState("");
  useEffect(() => {
    const ctx = canvas.current!.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, 900, 580);
    if (grid) {
      ctx.fillStyle = "#ccded9";
      for (let x = 20; x < 900; x += 24)
        for (let y = 20; y < 580; y += 24) ctx.fillRect(x, y, 2, 2);
    }
    for (const line of lines) {
      ctx.strokeStyle = line.color;
      ctx.lineWidth = line.color === "#ffffff" ? 32 : 4;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      line.points.forEach(([x, y]) => ctx.lineTo(x, y));
      ctx.stroke();
    }
  }, [lines, grid]);
  function point(e: React.PointerEvent<HTMLCanvasElement>): [number, number] {
    const r = e.currentTarget.getBoundingClientRect();
    return [
      ((e.clientX - r.left) * 900) / r.width,
      ((e.clientY - r.top) * 580) / r.height,
    ];
  }
  return (
    <>
      <canvas
        ref={canvas}
        width={900}
        height={580}
        className="w-full touch-none rounded-lg"
        onPointerDown={(e) => {
          if (!e.isPrimary) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          set((old) => [...old, { color: pen, points: [point(e)] }]);
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            const p = point(e);
            set((old) => {
              const last = old.at(-1);
              return last
                ? [
                    ...old.slice(0, -1),
                    { ...last, points: [...last.points, p] },
                  ]
                : old;
            });
          }
        }}
      />
      <button onClick={() => color("#142c26")}>Pen</button>
      <button onClick={() => color("#059669")}>Emerald</button>
      <button onClick={() => color("#ffffff")}>Eraser</button>
      <button onClick={() => toggle(!grid)}>Grid</button>
      <button onClick={() => set(lines.slice(0, -1))}>Undo</button>
      <input
        placeholder="Diagram caption"
        value={caption}
        onChange={(e) => label(e.target.value)}
      />
      <button
        disabled={!lines.length}
        onClick={() => {
          const src = canvas.current!.toDataURL("image/png");
          ed.chain()
            .focus()
            .insertContent({
              type: "image",
              attrs: {
                src,
                alt: caption || "Sketch",
                strokes: JSON.stringify(lines),
              },
            })
            .run();
          close();
        }}
      >
        Insert editable drawing
      </button>
    </>
  );
}
