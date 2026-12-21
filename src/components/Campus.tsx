"use client";
import {
  CalendarRange, ChevronDown, ClipboardCheck, Clock3, GraduationCap,
  ListChecks, NotebookPen, Settings2, Timer,
} from "lucide-react";
import { useState } from "react";
import { doc, runTransaction, updateDoc } from "firebase/firestore";
import { getOwnerFirestore, ownerCollection } from "@/lib/firebase";
import { useRecords } from "@/hooks/useRecords";
import { courseName, courseId } from "@/lib/courses";
import { dayShift } from "@/lib/study";
import {
  clockLabel,
  schoolInstant,
  weekdays,
  type ClassSlot,
} from "@/data/schedule";
import { saveItem, type Planner, type PlannerItem } from "@/hooks/usePlanner";
import { downloadFile } from "./NotebookTools";

type Meeting = ClassSlot & {
  teacher?: string;
  room?: string;
  term?: string;
  cancelled?: string[];
};
export function lecture(subject: string, date: string, catchUp = false) {
  sessionStorage.setItem(
    "startLecture",
    JSON.stringify({ subject, date, catchUp }),
  );
  location.hash = "#notes/lecture";
}
export function Today({ planner: p }: { planner: Planner }) {
  const next = meetings(p).find((m) => schoolInstant(m.date, m.end) > p.now);
  const due = p.agenda.filter(
    (i) => i.status !== "Done" && i.when.startsWith(p.today),
  );
  return (
    <article className="glass-card student-card col-span-full daily-brief">
      <svg className="class-orbit" viewBox="0 0 360 145" aria-hidden="true" fill="none">
        <g stroke="currentColor" strokeOpacity="0.21" transform="rotate(-24 218 120)">
          {[0, 1, 2, 3, 4, 5, 6].map((i) => (
            <ellipse key={i} cx="218" cy="132" rx={84 + i * 18} ry={24 + i * 10} />
          ))}
        </g>
        <g fill="currentColor">
          <path d="M255 74q0 14 14 14-14 0-14 14 0-14-14-14 14 0 14-14" />
          <circle cx="136" cy="120" r="3" />
          <circle cx="304" cy="106" r="2" />
        </g>
      </svg>
      <section>
        <div className="brief-label">
          <GraduationCap size={19} aria-hidden /> Next class
        </div>
        <h2>{next ? courseName(next.subject) : "No upcoming classes"}</h2>
        {next && (
          <>
            <div className="class-time">
              <Clock3 size={15} aria-hidden />
              <span>
                {next.date === p.today ? "Today" : new Date(next.date + "T00:00:00Z")
                  .toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" })}
                {" · "}{clockLabel(next.start)} – {clockLabel(next.end)}
                {next.room ? " · " + next.room : ""}
              </span>
            </div>
            <button onClick={() => lecture(next.subject, next.date)}>
              <NotebookPen size={16} aria-hidden /> Lecture note
            </button>
          </>
        )}
      </section>
      <section>
        <h2 className="brief-label">
          <ClipboardCheck size={17} aria-hidden /> Due today
          <span>{due.length}</span>
        </h2>
        {due.length ? (
          <ul>
            {due.slice(0, 3).map((i) => (
              <li key={i.id}>
                <time dateTime={i.when}>{clockLabel(i.when.slice(11))}</time>
                <span>{i.title}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p>Nothing due today.</p>
        )}
        <div className="brief-actions">
          <a href="#outputs"><ListChecks size={17} aria-hidden />Assignments</a>
          <a href="#focus"><Timer size={16} aria-hidden />Study</a>
        </div>
      </section>
    </article>
  );
}
function meetings(p: Planner) {
  return Array.from({ length: 8 }, (_, i) => dayShift(p.today, i))
    .flatMap((date) =>
      ((p.week.slots || []) as Meeting[])
        .filter(
          (s) =>
            s.day === new Date(date).getUTCDay() &&
            !s.cancelled?.includes(date),
        )
        .map((s) => ({ ...s, date })),
    )
    .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
}
const stamp = (when: string) =>
  new Date(schoolInstant(when.slice(0, 10), when.slice(11)))
    .toISOString()
    .replace(/[-:]/g, "")
    .slice(0, 15) + "Z";
function ics(p: Planner) {
  const list = [
    ...meetings(p).map((m) => ({
      id: m.id + m.date,
      title: courseName(m.subject),
      when: m.date + "T" + m.start,
      end: m.date + "T" + m.end,
    })),
    ...p.agenda
      .filter((a) => a.status !== "Done")
      .map((a) => ({ ...a, end: "" })),
  ];
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Alwyn Daily//Agenda//EN",
  ];
  for (const a of list)
    lines.push(
      "BEGIN:VEVENT",
      "UID:" + encodeURIComponent(a.id) + "@alwyndaily",
      "DTSTAMP:" +
        new Date().toISOString().replace(/[-:]/g, "").slice(0, 15) +
        "Z",
      "DTSTART:" + stamp(a.when),
      ...(a.end ? ["DTEND:" + stamp(a.end)] : []),
      "SUMMARY:" + a.title.replace(/[\r\n]/g, " ").replace(/([,;\\])/g, "\\$1"),
      "END:VEVENT",
    );
  downloadFile(
    [...lines, "END:VCALENDAR", ""].join("\r\n"),
    "Agenda.ics",
    "text/calendar",
  );
}
function parseCalendar(raw: string) {
  return raw
    .split("BEGIN:VEVENT")
    .slice(1)
    .flatMap((part) => {
      const title = part.match(/^SUMMARY:(.+)/m)?.[1].trim(),
        m = part.match(
          /^DTSTART:(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})\d{2}(Z?)\r?$/m,
        );
      if (!title || !m || part.includes("RRULE:")) return [];
      const date = new Date(
        m[1] +
          "-" +
          m[2] +
          "-" +
          m[3] +
          "T" +
          m[4] +
          ":" +
          m[5] +
          (m[6] || "+08:00"),
      );
      if (!Number.isFinite(+date)) return [];
      return [
        { title, when: new Date(+date + 28800000).toISOString().slice(0, 16) },
      ];
    });
}
export function Agenda({ planner: p }: { planner: Planner }) {
  const [csv, edit] = useState(""),
    [term, name] = useState(""),
    [msg, report] = useState(""),
    [events, preview] = useState<{ title: string; when: string }[]>([]);
  const slots = csv
    .trim()
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      const [subject, d, start, end, section = "", room = "", teacher = ""] =
        line.split(",").map((s) => s.trim());
      return {
        subject,
        day: Number(d),
        start,
        end,
        section,
        room,
        teacher,
        term,
      };
    });
  const valid =
    slots.length > 0 &&
    slots.length <= 80 &&
    slots.every(
      (s, i) =>
        s.subject &&
        Number.isInteger(s.day) &&
        s.day >= 0 &&
        s.day <= 6 &&
        [s.start, s.end].every((x) => /^([01]\d|2[0-3]):[0-5]\d$/.test(x)) &&
        s.start < s.end &&
        ![...(p.week.slots || []), ...slots.slice(0, i)].some(
          (x) => x.day === s.day && x.start < s.end && s.start < x.end,
        ),
    );
  const ref = doc(ownerCollection("schedule"), "weekly");
  async function apply() {
    try {
      const update: Record<string, Meeting> = {};
      for (const s of slots) {
        const id = crypto.randomUUID();
        update["slots." + id] = { ...s, id };
      }
      await runTransaction(getOwnerFirestore(), async (tx) => {
        const snapshot = await tx.get(ref);
        if (
          JSON.stringify(
            (Object.values(snapshot.data()?.slots || {}) as Meeting[])
              .map((s) => s.id)
              .sort(),
          ) !== JSON.stringify((p.week.slots || []).map((s) => s.id).sort())
        )
          throw Error();
        tx.update(ref, update);
      });
      report("Timetable saved.");
      edit("");
    } catch {
      report("Could not import. Check the timetable and connection.");
    }
  }
  async function archive() {
    if (
      !term.trim() ||
      !confirm(
        "Archive the current schedule as " +
          term +
          " and clear the weekly timetable? Notes, grades and attendance stay in your account.",
      )
    )
      return;
    try {
      const saved = doc(ownerCollection("coursePlans"));
      await runTransaction(getOwnerFirestore(), async (tx) => {
        const data = (await tx.get(ref)).data();
        if (!data?.slots || JSON.stringify(data.slots) === JSON.stringify({}))
          throw Error();
        const actual = Object.values(data.slots) as Meeting[];
        if (
          actual.length !== p.week.slots?.length ||
          actual.some(
            (s) =>
              !p.week.slots?.some(
                (x) =>
                  x.id === s.id &&
                  x.subject === s.subject &&
                  x.start === s.start &&
                  x.end === s.end &&
                  x.day === s.day,
              ),
          )
        )
          throw Error();
        tx.set(saved, { term, slots: data.slots, finished: Date.now() });
        tx.update(ref, { slots: {} });
      });
      report("Timetable archived. Import the next term below.");
    } catch {
      report("No changes made. Check the timetable and try again.");
    }
  }
  const archived = useRecords<{ term: string; slots: Record<string, Meeting> }>(
    "coursePlans",
  );
  const week = [
    ...meetings(p).map((m) => ({
      when: m.date + "T" + m.start,
      title: courseName(m.subject),
      meeting: m,
    })),
    ...p.agenda
      .filter(
        (a) =>
          a.when.slice(0, 10) >= p.today &&
          a.when.slice(0, 10) <= dayShift(p.today, 7) &&
          a.status !== "Done",
      )
      .map((a) => ({ when: a.when, title: a.title, meeting: null })),
  ].sort((a, b) => a.when.localeCompare(b.when));
  return (
    <article className="glass-card student-card col-span-full agenda-tools">
      <details>
        <summary>
          <CalendarRange aria-hidden size={18} /> Coming week · {week.length} events
          <ChevronDown aria-hidden size={16} />
        </summary>
        {week.map(({ when, title, meeting: m }, i) => (
          <div key={i} className="py-2 border-b border-emerald-500/15">
            <small>{when.replace("T", " · ")}</small>
            <h3>{title}</h3>
            {m && (
              <>
                <p>{[m.room, m.teacher, m.term].filter(Boolean).join(" · ")}</p>
                <button onClick={() => lecture(m.subject, m.date)}>
                  Lecture note
                </button>
                <button
                  onClick={async () => {
                    if (!confirm("Cancel this meeting on " + m.date + "?"))
                      return;
                    try {
                      const { updateDoc, arrayUnion } =
                        await import("firebase/firestore");
                      await updateDoc(ref, {
                        ["slots." + m.id + ".cancelled"]: arrayUnion(m.date),
                      });
                    } catch {
                      report("Could not cancel.");
                    }
                  }}
                >
                  Cancel meeting
                </button>
              </>
            )}
          </div>
        ))}
        <button onClick={() => ics(p)}>Export week & open tasks (.ics)</button>
        <label>
          Preview one-time UTC or Manila events (.ics). Recurring and named
          timezone entries are skipped.
          <input
            type="file"
            accept=".ics"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (file) {
                const rows = parseCalendar(await file.text());
                preview(rows);
                report(rows.length + " supported events");
              }
            }}
          />
        </label>
        {events.map((a, i) => (
          <button
            key={i}
            disabled={p.agenda.some(
              (x) => x.title === a.title && x.when === a.when,
            )}
            onClick={() =>
              saveItem("activity", {
                ...a,
                subject: "Personal",
                notes: "Calendar import",
              }).catch((e) => report(e.message))
            }
          >
            Add {a.title} · {a.when}
          </button>
        ))}
      </details>
      <details>
        <summary>
          <Settings2 aria-hidden size={18} /> Semester setup & CSV import
          <ChevronDown aria-hidden size={16} />
        </summary>
        <input
          placeholder="Term name"
          value={term}
          onChange={(e) => name(e.target.value)}
        />
        <p>
          One class per line. Subject, day (Sun 0 to Sat 6), start, end,
          section, room, instructor. Use 24-hour times.
        </p>
        <button
          onClick={() =>
            edit("Calculus 2,1,14:00,17:00,1D,501,Professor Santos")
          }
        >
          Preview example
        </button>
        <input
          type="file"
          accept=".csv"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (f) edit(await f.text());
          }}
        />
        <textarea
          rows={4}
          aria-label="Class rows"
          value={csv}
          onChange={(e) => edit(e.target.value)}
        />
        {slots.slice(0, 80).map((s, i) => (
          <p key={i}>
            {courseName(s.subject)} · {weekdays[s.day]} {s.start}–{s.end}
          </p>
        ))}
        {!!csv && !valid && (
          <p>Check times, overlapping classes and the 80-row limit.</p>
        )}
        <button disabled={!valid || !p.week.slots} onClick={apply}>
          Add classes
        </button>
        <h3>Close semester</h3>
        <p>
          Review grades and export notebooks first. This archives the timetable
          only.
        </p>
        <a href="#grades">Review grades</a>
        <a href="#notes">Notes</a>
        <button
          disabled={!term.trim() || !p.week.slots?.length}
          onClick={archive}
        >
          Archive timetable
        </button>
        {Object.entries(archived.rows || {}).map(([id, row]) => (
          <details key={id}>
            <summary>{row.term}</summary>
            {Object.values(row.slots).map((s) => (
              <p key={s.id}>
                {s.subject} · {weekdays[s.day]} {s.start}–{s.end}
              </p>
            ))}
            <button
              onClick={() =>
                downloadFile(JSON.stringify(row), row.term + ".json")
              }
            >
              Download
            </button>
          </details>
        ))}
      </details>
      <p role="status">{msg}</p>
    </article>
  );
}
export function Submission({ item }: { item: PlannerItem }) {
  const [msg, report] = useState("");
  const data =
    (item as PlannerItem & { submission?: Record<string, string> })
      .submission || {};
  return (
    <details className="student-card">
      <summary>Submission · {data.stage || "Draft"}</summary>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const submission = Object.fromEntries(new FormData(e.currentTarget));
          try {
            await updateDoc(doc(ownerCollection("outputs"), item.id), {
              submission,
            });
            report("Saved");
          } catch {
            report("Unable to save.");
          }
        }}
      >
        <select name="stage" defaultValue={data.stage}>
          {["Draft", "Ready", "Submitted", "Returned", "Graded"].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
        <textarea
          name="steps"
          placeholder="Milestones, one per line"
          defaultValue={data.steps}
        />
        <input
          name="minutes"
          type="number"
          min="0"
          placeholder="Estimated minutes"
          defaultValue={data.minutes}
        />
        <input
          name="team"
          placeholder="Group members"
          defaultValue={data.team}
        />
        <input
          name="receipt"
          type="url"
          placeholder="Submission or receipt URL"
          defaultValue={data.receipt}
        />
        <button>Save submission details</button>
        <a href="#grades">Record grade</a>
        <p role="status">{msg}</p>
      </form>
    </details>
  );
}
