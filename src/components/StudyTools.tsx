"use client";
import {
  useContext,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import type { Editor } from "@tiptap/core";
import { updateDoc, addDoc, doc, setDoc, deleteDoc } from "firebase/firestore";
import { isActivated, isMobileDevice } from "./SeraaaDeskbot";
import {
  ownerCollection,
  getWorkspaceUid,
  getClientAuth,
  isWorkspaceOwner,
} from "@/lib/firebase";
import { markdown, type Note } from "@/types/notes";
import { useRecords } from "@/hooks/useRecords";
import type { Workspace } from "@/hooks/useNotes";
import { saveItem } from "@/hooks/usePlanner";
import { Modal } from "./NotesSidebar";
import { ClockContext } from "./StudyClock";
import { downloadFile } from "./NotebookTools";
import { Sketch, Formula } from "./VisualNotes";

const options = [
  "Text",
  "H1 heading",
  "H2 heading",
  "H3 heading",
  "Todo checklist",
  "Bullet list",
  "Numbered list",
  "Toggle answer",
  "Callout",
  "Code",
  "Quote",
  "Table",
  "Divider",
];
export function InsertPicker({
  ed,
  manual,
  close,
}: {
  ed: Editor;
  manual: boolean;
  close: () => void;
}) {
  const [filter, set] = useState(""),
    [current, pick] = useState(0),
    [dismiss, hide] = useState("");
  const { $from, empty } = ed.state.selection;
  const match =
    empty && !$from.parent.type.spec.code
      ? /(?:^|\s)(\/[a-z0-9]*)$/i.exec(
          $from.parent.textBetween(0, $from.parentOffset),
        )
      : null;
  const token = match?.[1] || "",
    key = $from.pos + token;
  const q = manual ? filter : token.slice(1);
  const list = options.filter((x) => x.toLowerCase().includes(q.toLowerCase()));
  const active = manual || !!(token && dismiss !== key && list.length);
  function exit() {
    hide(key);
    close();
    set("");
  }
  function apply(x: string) {
    const c = ed.chain().focus();
    if (token) c.deleteRange({ from: $from.pos - token.length, to: $from.pos });
    switch (x.split(" ")[0]) {
      case "Text":
        c.setParagraph();
        break;
      case "Todo":
        c.toggleTaskList();
        break;
      case "Bullet":
        c.toggleBulletList();
        break;
      case "Numbered":
        c.toggleOrderedList();
        break;
      case "Toggle":
        c.setDetails();
        break;
      case "Callout":
        c.toggleBlockquote().insertContent("💡 ");
        break;
      case "Quote":
        c.toggleBlockquote();
        break;
      case "Code":
        c.toggleCodeBlock();
        break;
      case "Table":
        c.insertTable({ rows: 3, cols: 3, withHeaderRow: true });
        break;
      case "Divider":
        c.setHorizontalRule();
        break;
      default:
        c.toggleHeading({ level: Number(x[1]) as 1 | 2 | 3 });
    }
    exit();
    c.run();
  }
  useEffect(() => pick(0), [q, manual]);
  useEffect(() => {
    if (!active) return;
    function keys(e: KeyboardEvent) {
      if (e.isComposing || (!manual && !ed.isFocused)) return;
      if (!["ArrowUp", "ArrowDown", "Enter", "Escape"].includes(e.key)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.key === "Escape") exit();
      else if (e.key === "Enter") {
        if (list.length) apply(list[current] || list[0]);
      } else if (list.length)
        pick(
          (current + (e.key === "ArrowUp" ? -1 : 1) + list.length) %
            list.length,
        );
    }
    window.addEventListener("keydown", keys, true);
    return () => window.removeEventListener("keydown", keys, true);
  });
  if (!active) return null;
  return (
    <div className="insert-palette" role="toolbar" aria-label="Insert block">
      {manual && (
        <input
          autoFocus
          aria-label="Search blocks"
          placeholder="Search blocks"
          value={q}
          onChange={(e) => set(e.target.value)}
        />
      )}
      {list.map((x, i) => (
        <button
          key={x}
          aria-pressed={current === i}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => apply(x)}
        >
          {x}
        </button>
      ))}
      <button onClick={exit}>Close</button>
    </div>
  );
}
type Setter<T> = Dispatch<SetStateAction<T>>;
type Tools = {
  note: Note;
  setPanel: Setter<string>;
  view: boolean;
  selected: string;
  size: number;
  more: boolean;
  expand: Setter<boolean>;
  ed: Editor;
  picker: Setter<boolean>;
};
export function StudyTools({
  note,
  setPanel,
  view,
  selected,
  size,
  more,
  expand,
  ed,
  picker,
}: Tools) {
  const clock = useContext(ClockContext);
  const [time, tick] = useState(Date.now());
  useEffect(() => {
    if (!clock?.round) return;
    const id = setInterval(() => tick(Date.now()), 1000);
    return () => clearInterval(id);
  }, [clock?.round]);
  const round = clock?.round;
  const left = round
    ? Math.max(0, Math.ceil((round.end ? round.end - time : round.left) / 1000))
    : 0;
  return (
    <div className="study-strip">
      {!view && (
        <div className="mobile-actions">
          <button onClick={() => ed.chain().focus().undo().run()}>Undo</button>
          <button
            onClick={() => ed.chain().focus().toggleHeading({ level: 2 }).run()}
          >
            H2
          </button>
          <button
            aria-label="Bold selection"
            onClick={() => ed.chain().focus().toggleBold().run()}
          >
            <b>B</b>
          </button>
          <button onClick={() => ed.chain().focus().toggleTaskList().run()}>
            Tasks
          </button>
          <button onClick={() => picker(true)}>+ Insert</button>
          <button onClick={() => expand(!more)}>
            {more ? "Less" : "More"}
          </button>
        </div>
      )}
      {clock?.done && !round && !view && (
        <button onClick={() => setPanel("Study")}>Session takeaway</button>
      )}
      {selected && (
        <>
          <button onClick={() => setPanel("Flashcard")}>+ Card</button>
          {!view && (
            <button onClick={() => setPanel("Assignment")}>+ Assignment</button>
          )}
        </>
      )}
      {round && (
        <button onClick={() => setPanel("Study")}>
          {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}
        </button>
      )}
      {note.conflictOf && !view && (
        <button onClick={() => setPanel("Compare & split")}>Compare</button>
      )}
      {size > 600 * 1024 && (
        <button
          onClick={() => downloadFile(JSON.stringify(note), "draft.json")}
        >
          {Math.ceil(size / 1024)} KB · Download
        </button>
      )}
    </div>
  );
}
type Card = {
  prompt: string;
  answer: string;
  due: number;
  interval: number;
  source: string;
  course: string;
};
export function Recall() {
  const { rows, error } = useRecords<Card>("reviewCards");
  const [now, tick] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => tick(Date.now()), 15000);
    return () => clearInterval(id);
  }, []);
  const [show, reveal] = useState(false),
    [message, msg] = useState("");
  const due = Object.entries(rows || {})
    .filter(([, x]) => x.due <= now)
    .sort((a, b) => a[1].due - b[1].due);
  if (!rows && !error) return null;
  const [id, c] = due[0] || [];
  function rate(good: boolean) {
    const interval = good ? Math.min(90, (c.interval || 0) * 2 + 1) : 0;
    reveal(false);
    void setDoc(
      doc(ownerCollection("reviewCards"), id),
      { interval, due: Date.now() + (interval ? interval * 86400000 : 600000) },
      { merge: true },
    ).catch(() => msg("Could not update review."));
  }
  return (
    <article className="glass-card student-card mb-4">
      <h2>Active recall · {due.length} due</h2>
      {c ? (
        <>
          <small>{c.course}</small>
          <p>{c.prompt}</p>
          {show ? (
            <>
              <p>{c.answer}</p>
              <button onClick={() => rate(false)}>Again · 10 min</button>
              <button onClick={() => rate(true)}>Got it</button>
              <button
                onClick={() => {
                  const answer = prompt("Edit answer", c.answer);
                  if (answer?.trim())
                    void setDoc(
                      doc(ownerCollection("reviewCards"), id),
                      { answer },
                      { merge: true },
                    ).catch(() => msg("Could not edit card."));
                }}
              >
                Edit answer
              </button>
              <button
                onClick={() => {
                  if (confirm("Remove this card?"))
                    void deleteDoc(
                      doc(ownerCollection("reviewCards"), id),
                    ).catch(() => msg("Could not delete card."));
                }}
              >
                Remove
              </button>
            </>
          ) : (
            <button onClick={() => reveal(true)}>Reveal</button>
          )}
          <a href={"#notes/" + c.source}>Open source</a>
        </>
      ) : (
        <p>Select a passage in Notes to create a study card.</p>
      )}
      <p role="status">{error || message}</p>
    </article>
  );
}
type Props = {
  name: string;
  ed: Editor;
  note: Note;
  selected: string;
  w: Workspace;
  patch: (v: Partial<Note>) => void;
  open: (id: string) => void;
  close: () => void;
};
export function StudyPanel({
  name,
  ed,
  note,
  selected,
  w,
  patch,
  open,
  close,
}: Props) {
  const clock = useContext(ClockContext);
  const course =
    w.subjects.find((s) => s.id === note.subjectId)?.name || "General";
  const [text, set] = useState(
      name === "Assignment" ? selected.slice(0, 120) : "",
    ),
    [answer, edit] = useState(selected),
    [date, due] = useState(""),
    [message, msg] = useState(""),
    [minutes, duration] = useState(25);
  const [suggestion, suggest] = useState("");
  const [reference, ref] = useState({
    author: "",
    year: "",
    title: "",
    url: "",
    page: "",
  });
  const [target, choose] = useState(note.conflictOf || ""),
    [page, jump] = useState(1),
    [url, source] = useState("");
  const other = w.notes.find((n) => n.id === target);
  const bookmark = "reader:" + getWorkspaceUid() + ":" + note.id;
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );
  function insert(value: string) {
    if (!value.trim() || !ed.isEditable) return;
    close();
    ed.chain()
      .focus()
      .insertContent(
        value.split("\n").map((line) => ({
          type: "paragraph",
          content: line ? [{ type: "text", text: line }] : [],
        })),
      )
      .run();
  }
  const selector = (
    <select
      aria-label="Choose note"
      value={target}
      onChange={(e) => choose(e.target.value)}
    >
      <option value="">Choose note</option>
      {w.notes
        .filter((n) => n.id !== note.id)
        .map((n) => (
          <option value={n.id} key={n.id}>
            {n.title || "Untitled"}
          </option>
        ))}
    </select>
  );
  if (name === "PDF")
    return (
      <aside className="pdf-reader">
        <button onClick={close}>Close reader</button>
        <input
          aria-label="Open local PDF"
          type="file"
          accept="application/pdf"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file?.type === "application/pdf") {
              source(URL.createObjectURL(file));
              jump(Number(localStorage.getItem(bookmark + file.name)) || 1);
              set(file.name);
            }
          }}
        />
        {url && (
          <>
            <label>
              Page{" "}
              <input
                type="number"
                min={1}
                value={page}
                onChange={(e) => jump(Math.max(1, +e.target.value))}
              />
            </label>
            <button
              onClick={() => {
                localStorage.setItem(bookmark + text, String(page));
                msg("Page bookmarked on this device");
              }}
            >
              Bookmark
            </button>
            {ed.isEditable && (
              <button
                onClick={() =>
                  ed
                    .chain()
                    .focus()
                    .insertContent({
                      type: "text",
                      text: "(" + text + ", p. " + page + ")",
                    })
                    .run()
                }
              >
                Cite page
              </button>
            )}
            <small>{message}</small>
            <iframe title="Local reference" src={url + "#page=" + page} />
          </>
        )}
      </aside>
    );
  return (
    <Modal title={name} close={close}>
      {name === "Study" && (
        <>
          <p>
            {course} · {note.title}
          </p>
          {clock?.round ? (
            <>
              <button onClick={clock.toggle}>
                {clock.round.end ? "Pause" : "Resume"}
              </button>
              <button onClick={clock.reset}>Stop</button>
            </>
          ) : (
            <>
              <label>
                Minutes
                <input
                  type="number"
                  min="1"
                  max="180"
                  value={minutes}
                  onChange={(e) => duration(+e.target.value)}
                />
              </label>
              <button
                disabled={
                  !clock?.ready ||
                  !Number.isInteger(minutes) ||
                  minutes < 1 ||
                  minutes > 180
                }
                onClick={() => {
                  clock?.start(course, minutes);
                  close();
                }}
              >
                Start focus session
              </button>
            </>
          )}
          {clock?.done && ed.isEditable && (
            <button onClick={() => insert("Session takeaway — ")}>
              Add takeaway
            </button>
          )}
        </>
      )}
      {name === "Flashcard" && (
        <>
          <button
            onClick={() => {
              const { $from } = ed.state.selection;
              for (let i = $from.depth; i > 0; i--) {
                const node = $from.node(i);
                if (node.type.name === "details") {
                  set(node.firstChild?.textContent || "");
                  edit(node.lastChild?.textContent || "");
                  return;
                }
              }
              msg("Place the cursor inside a collapsible question first.");
            }}
          >
            Use current question and hidden answer
          </button>
          <input
            placeholder="Question or cloze prompt"
            value={text}
            onChange={(e) => set(e.target.value)}
          />
          <textarea
            rows={5}
            placeholder="Answer"
            value={answer}
            onChange={(e) => edit(e.target.value)}
          />
          {isWorkspaceOwner() &&
            isActivated() &&
            !isMobileDevice() &&
            answer.trim() &&
            answer.length < 650 && (
              <details>
                <summary>Optional · Ask Seraaa for a question</summary>
                <p>
                  Only this request and page label (More) will be sent for AI
                  processing.
                </p>
                <pre>
                  {"Write one study question based only on this passage. No answer.\n" +
                    answer}
                </pre>
                <button
                  onClick={async () => {
                    try {
                      const token =
                        await getClientAuth().currentUser?.getIdToken();
                      const res = await fetch("/api/seraaa-chat", {
                        method: "POST",
                        headers: {
                          Authorization: "Bearer " + token,
                          "Content-Type": "application/json",
                        },
                        body: JSON.stringify({
                          message:
                            "Write one study question based only on this passage. No answer.\n" +
                            answer,
                          history: [],
                          appContext: { currentPage: "More" },
                        }),
                      });
                      if (!res.ok) throw Error();
                      suggest((await res.json()).reply);
                    } catch {
                      msg("AI unavailable. Enter a question manually.");
                    }
                  }}
                >
                  Send this excerpt
                </button>
                {suggestion && (
                  <>
                    <p>{suggestion}</p>
                    <button onClick={() => set(suggestion)}>
                      Use after checking against source
                    </button>
                  </>
                )}
              </details>
            )}
          <button
            onClick={() => {
              const word = prompt("Hide which words?");
              if (word && answer.includes(word)) {
                set(answer.replace(word, "____"));
                edit(word);
              }
            }}
          >
            Make a blank
          </button>
          <button
            disabled={!text.trim() || !answer.trim()}
            onClick={async () => {
              try {
                await addDoc(ownerCollection("reviewCards"), {
                  prompt: text,
                  answer,
                  course,
                  source: note.id,
                  interval: 0,
                  due: Date.now(),
                });
                close();
              } catch {
                msg("Could not create card.");
              }
            }}
          >
            Add to Study
          </button>
        </>
      )}
      {name === "Assignment" && <RelatedTasks id={note.id} />}
      {name === "Assignment" && (
        <>
          <p>{course} · Manila time · 48-hour reminder</p>
          <input
            placeholder="Assignment"
            maxLength={120}
            value={text}
            onChange={(e) => set(e.target.value)}
          />
          <input
            aria-label="Deadline"
            type="datetime-local"
            value={date}
            onChange={(e) => due(e.target.value)}
          />
          <button
            disabled={!date || !text.trim()}
            onClick={async () => {
              try {
                await saveItem("output", {
                  subject: course,
                  title: text,
                  when: date,
                  notes: "#notes/" + note.id + "\n" + selected.slice(0, 1250),
                });
                close();
              } catch (e) {
                msg(String(e));
              }
            }}
          >
            Create assignment
          </button>
        </>
      )}
      {name === "Links & tags" && (
        <>
          <label>
            Tags, separated by commas
            <input
              defaultValue={note.tags?.join(", ")}
              onBlur={(e) =>
                patch({
                  tags: e.target.value
                    .split(",")
                    .map((x) => x.trim())
                    .filter(Boolean),
                })
              }
            />
          </label>
          {selector}
          <button
            disabled={!other}
            onClick={() => {
              if (other) {
                ed.chain()
                  .focus()
                  .insertContent({
                    type: "text",
                    text: other.title || "Untitled",
                    marks: [
                      { type: "link", attrs: { href: "#notes/" + other.id } },
                    ],
                  })
                  .run();
                close();
              }
            }}
          >
            Link note
          </button>
          <h3>Linked pages</h3>
          {w.notes
            .filter(
              (n) =>
                note.rich?.includes("#notes/" + n.id) ||
                n.rich?.includes("#notes/" + note.id),
            )
            .map((n) => (
              <button key={n.id} onClick={() => open(n.id)}>
                {n.title}
              </button>
            ))}
        </>
      )}
      {name === "Compare & split" && (
        <>
          {selector}
          <div className="compare-docs">
            <pre>{markdown(note)}</pre>
            <pre>{other && markdown(other)}</pre>
          </div>
          {other && (
            <button
              onClick={() => {
                const extra = other.rich
                  ? JSON.parse(other.rich).content
                  : [
                      {
                        type: "paragraph",
                        content: [{ type: "text", text: markdown(other) }],
                      },
                    ];
                ed.commands.insertContentAt(ed.state.doc.content.size, extra);
                close();
              }}
            >
              Append other page here
            </button>
          )}
          <button
            disabled={!selected}
            onClick={() => {
              const copy = {
                ...note,
                rich: "",
                title: note.title + " · Part 2",
                blocks: [
                  {
                    type: "paragraph" as const,
                    id: "part",
                    text: selected,
                    indent: 0,
                  },
                ],
              };
              open(w.create(note.subjectId, null, copy));
            }}
          >
            Copy selection to new note as text
          </button>
          <p>Check the new note before removing the original passage.</p>
        </>
      )}
      {name === "Sources" && (
        <>
          {Object.entries(reference).map(([key, value]) => (
            <label key={key}>
              {key === "url" ? "URL or DOI" : key}
              <input
                value={value}
                onChange={(e) => {
                  const draft = { ...reference, [key]: e.target.value };
                  ref(draft);
                  set(
                    [
                      draft.author,
                      draft.year && "(" + draft.year + ")",
                      draft.title,
                      draft.url,
                      draft.page && "p. " + draft.page,
                    ]
                      .filter(Boolean)
                      .join(". "),
                  );
                }}
              />
            </label>
          ))}
          {(!reference.author || !reference.title || !reference.year) && (
            <p>Check for a missing author, title or date.</p>
          )}
          <label>Editable citation</label>
          <input
            placeholder="Author · Year · Title · URL or DOI · Page"
            value={text}
            onChange={(e) => set(e.target.value)}
          />
          <button
            disabled={!text.trim()}
            onClick={() => {
              patch({ sources: [...(note.sources || []), text] });
              set("");
            }}
          >
            Save reference
          </button>
          {note.sources?.map((s, i) => (
            <div key={i}>
              <p>{s}</p>
              <button onClick={() => insert("[" + (i + 1) + "]")}>Cite</button>
              <button onClick={() => insert("[" + (i + 1) + "] " + s)}>
                Footnote
              </button>
            </div>
          ))}
          <button
            onClick={() =>
              insert(
                "References\n" +
                  note.sources
                    ?.map((s, i) => "[" + (i + 1) + "] " + s)
                    .join("\n"),
              )
            }
            disabled={!note.sources?.length}
          >
            Insert bibliography
          </button>
        </>
      )}
      {name === "Paper tools" && (
        <>
          <button
            onClick={() =>
              insert(
                [note.title, course, new Date().toLocaleDateString()].join(
                  "\n",
                ),
              )
            }
          >
            Title block
          </button>
          <button
            onClick={() => {
              const lines = ["Contents"];
              ed.state.doc.descendants((n) => {
                if (n.type.name === "heading")
                  lines.push(lines.length + ". " + n.textContent);
              });
              insert(lines.join("\n"));
            }}
          >
            Insert contents
          </button>
          <input
            placeholder="Figure caption"
            value={text}
            onChange={(e) => set(e.target.value)}
          />
          <button onClick={() => insert("Figure — " + text)}>
            Add caption
          </button>
          <button
            onClick={() => {
              patch({
                paper: {
                  size: "A4",
                  margin: 1,
                  landscape: false,
                  numbers: true,
                  header: course,
                  footer: "",
                },
              });
              ed.chain()
                .selectAll()
                .setFontFamily("Times New Roman")
                .setFontSize("12pt")
                .updateAttributes("paragraph", { spacing: "2" })
                .run();
              close();
            }}
          >
            Format assignment · A4, 12 pt, double spacing
          </button>
        </>
      )}
      {name === "Sketch" && <Sketch ed={ed} close={close} />}
      {name === "Equation or code" && <Formula ed={ed} close={close} />}
      <p role="alert">{message}</p>
    </Modal>
  );
}

function RelatedTasks({ id }: { id: string }) {
  const { rows } = useRecords<{ title: string; notes?: string }>("outputs");
  const [message, msg] = useState("");
  const link = "#notes/" + id;
  return (
    <details>
      <summary>Attach or unlink an existing assignment</summary>
      {Object.entries(rows || {}).map(([key, x]) => {
        const lines = (x.notes || "").split("\n");
        const attached = lines.includes(link);
        return (
          <button
            key={key}
            onClick={async () => {
              const notes = (
                attached
                  ? lines.filter((line) => line !== link)
                  : [link, ...lines]
              ).join("\n");
              if (notes.length > 1500) return msg("Assignment notes are full");
              try {
                await updateDoc(doc(ownerCollection("outputs"), key), {
                  notes,
                });
              } catch {
                msg("Could not update link");
              }
            }}
          >
            {attached ? "Unlink" : "Link"} · {x.title}
          </button>
        );
      })}
      <p role="status">{message}</p>
    </details>
  );
}
