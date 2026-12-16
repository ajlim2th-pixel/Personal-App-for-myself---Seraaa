import {
  doc,
  getDocFromServer,
  getDocsFromServer,
  setDoc,
} from "firebase/firestore";
import { ownerCollection, type OwnerCollection } from "@/lib/firebase";
import { clockLabel, schoolInstant, type ClassSlot } from "@/data/schedule";
import { saveActivity, itemTime, type Planner } from "@/hooks/usePlanner";
import { php, type FinanceEntry } from "@/hooks/useFinance";
import type { FocusClock } from "@/hooks/useFocusClock";
import { datedRecords } from "@/hooks/useRecords";
import type { RecordRow } from "@/components/AttendanceSection";
import type { Book } from "@/components/GradesSection";
import type { Entry } from "@/components/Library";
import { courseId, courseName } from "../courses";
import {
  courseList,
  dayShift,
  streak,
  suggest,
  type Habit,
  type StudySession,
  type StudyCourse,
} from "../study";
import { budget, type Plan } from "../budget";
import { monday, summarize, highlights } from "../weekly";
import { clean, navigationTarget } from "./commands";
import type { Answer } from "./types";

export type Memory = { name: string; minutes: number; facts: string[] };
export const defaultMemory: Memory = { name: "", minutes: 25, facts: [] };
export function loadMemory(raw: string | null): Memory {
  try {
    const value = JSON.parse(raw ?? "null");
    if (
      typeof value?.name === "string" &&
      value.name.length <= 40 &&
      Number.isInteger(value.minutes) &&
      value.minutes >= 1 &&
      value.minutes <= 180 &&
      Array.isArray(value.facts) &&
      value.facts.length <= 20 &&
      value.facts.every(
        (f: unknown) => typeof f === "string" && f.length <= 160,
      )
    )
      return value;
  } catch {
    /* Ignore damaged preferences. */
  }
  return defaultMemory;
}
export type Proposal = {
  label: string;
  detail: string;
  online?: boolean;
  run: (signal: AbortSignal) => Promise<string>;
};
type Tools = {
  planner: Planner;
  clock: FocusClock;
  memory: Memory;
  privacy: boolean;
  remember: (value: Memory) => void;
  propose: (action: Proposal) => void;
  quiz: (excerpt: string, signal: AbortSignal) => Promise<string>;
  sensitive: (text: string) => boolean;
  cloud: boolean;
};

async function records<T>(name: OwnerCollection, start?: string, end?: string) {
  const ref =
    start && end ? datedRecords(name, start, end) : ownerCollection(name);
  const snap = await getDocsFromServer(ref);
  return Object.fromEntries(
    snap.docs.map((d) => [d.id, d.data() as T]),
  ) as Record<string, T>;
}

export async function allowance(today: string) {
  const [plan, wallet] = await Promise.all([
    records<Plan>("walletPlan"),
    getDocFromServer(doc(ownerCollection("accounts"), "walletBalances")),
  ]);
  const b = wallet.data();
  if (
    !b ||
    ![b.gotyme, b.gcash, b.cash, b.spaylaterPayable].every(
      (n) => Number.isSafeInteger(n) && n >= 0,
    )
  )
    return null;
  return budget(
    Object.values(plan),
    today,
    b.gotyme + b.gcash + b.cash - b.spaylaterPayable,
  ).daily;
}

export function briefingText(p: Planner, name: string, daily: number | null) {
  const day = new Date(p.today).getUTCDay();
  const classes = p.week.slots?.filter((s) => s.day === day) ?? [];
  const next = classes.find((c) => schoolInstant(p.today, c.end) > p.now);
  const due =
    p.outputs.items?.filter(
      (o) => o.status !== "Done" && o.when.startsWith(p.today),
    ) ?? [];
  const overdue =
    p.outputs.items?.filter(
      (o) => o.status !== "Done" && itemTime(o) < p.now,
    ) ?? [];
  const event = p.activities.items?.find(
    (a) =>
      a.when.startsWith(p.today) && itemTime(a) >= p.now && a.status !== "Done",
  );
  const lines = ["Here's your day, " + (name || "Alwyn") + "."];
  if (p.week.slots && !p.week.error) {
    lines.push(
      classes.length
        ? classes.length +
            (classes.length === 1 ? " class today." : " classes today.")
        : "No classes today.",
    );
    if (next)
      lines.push(
        courseName(next.subject) +
          (schoolInstant(p.today, next.start) <= p.now
            ? " is in progress."
            : " starts at " + clockLabel(next.start) + "."),
      );
  }
  if (p.outputs.items && !p.outputs.error) {
    lines.push(
      due.length
        ? due.length +
            " unfinished " +
            (due.length === 1 ? "output is" : "outputs are") +
            " due today. First up, " +
            due[0].title.slice(0, 75) +
            " at " +
            clockLabel(due[0].when.slice(11)) +
            "."
        : "No unfinished outputs due today.",
    );
    if (overdue.length) lines.push(overdue.length + " overdue in total.");
  }
  if (event)
    lines.push(
      event.title.slice(0, 75) +
        " at " +
        clockLabel(event.when.slice(11)) +
        ".",
    );
  if (daily !== null)
    lines.push("Your daily spending estimate is " + php(daily) + ".");
  return lines.join(" ");
}

export async function weekSummary(
  p: Planner,
  previous: boolean,
  privacy: boolean,
) {
  const start = dayShift(monday(p.today), previous ? -7 : 0);
  const end = previous ? dayShift(start, 6) : p.today;
  if (!p.outputs.items || p.outputs.error)
    return "Your outputs haven't loaded yet.";
  const [f, m, s, h, b] = await Promise.all([
    privacy
      ? Promise.resolve({} as Record<string, FinanceEntry>)
      : records<FinanceEntry>("expenses", start, end),
    records<RecordRow>("attendance", start, end),
    records<StudySession>("studySessions", start, end),
    records<Habit>("habits"),
    records<Book>("gradebooks"),
  ]);
  const w = summarize(
    {
      finance: Object.values(f),
      attendance: Object.values(m),
      sessions: Object.values(s),
      habits: Object.values(h),
      books: Object.values(b),
      outputs: p.outputs.items,
    },
    start,
    end,
  );
  const parts = highlights(w);
  if (!privacy && (w.money.income || w.money.spent))
    parts.push(
      "Spending was " +
        php(w.money.spent) +
        ", with net cash flow of " +
        php(w.net) +
        ".",
    );
  return (
    (previous ? "Last week. " : "This week. ") +
    (parts.join(" ") || "No matching activity recorded yet.")
  );
}

const normalize = (s: string) =>
  clean(s)
    .replace(/\btwo\b/g, "2")
    .replace(/\b(one|won)\b/g, "1")
    .replace(/\s/g, "");
function courseFor(text: string, courses: StudyCourse[]) {
  const query = normalize(text);
  const exact = courses.find(
    (c) => normalize(c.title) === query || normalize(c.subject) === query,
  );
  if (exact) return exact;
  const hits = courses.filter((c) => normalize(c.title).includes(query));
  return query.length >= 3 && hits.length === 1 ? hits[0] : undefined;
}

export function parseReminder(raw: string, today: string) {
  const m =
    /^(?:remind me|set (?:a )?reminder) to (.+?) (today|tomorrow|\d{4}-\d\d-\d\d)(?: at (\d{1,2})(?::(\d\d))?\s*([ap])?\.?m?\.?)?$/i.exec(
      raw.trim().replace(/[.!?]+$/, ""),
    );
  if (!m) return null;
  const day = m[2].toLowerCase();
  const date =
    day === "today" ? today : day === "tomorrow" ? dayShift(today, 1) : day;
  let hour = Number(m[3] ?? 9);
  const minutes = Number(m[4] ?? 0);
  if (
    !Number.isFinite(Date.parse(date)) ||
    new Date(date).toISOString().slice(0, 10) !== date
  )
    return null;
  if (hour > 23 || minutes > 59 || (m[5] && (hour < 1 || hour > 12)))
    return null;
  if (m[5]) hour = (hour % 12) + (m[5].toLowerCase() === "p" ? 12 : 0);
  const hhmm = (n: number) => String(n).padStart(2, "0");
  const time = hhmm(hour) + ":" + hhmm(minutes);
  return {
    title: m[1].trim(),
    when: date + "T" + time,
    end: hhmm((hour + 1) % 24) + ":" + hhmm(minutes),
  };
}

export function parseScore(raw: string) {
  const m =
    /^(?:record|save|log|add)\s+(?:a\s+|my\s+)?(?:(quiz|exam|activity|project|assignment|exercise|laboratory|participation)\s+)?(?:score\s+)?(?:of\s+)?(\d+(?:\.\d{1,2})?)\s*(?:out of|\/)\s*(\d+(?:\.\d{1,2})?)\s+(?:in|for|on)\s+(.+)$/i.exec(
      raw,
    );
  if (!m) return null;
  const kind = m[1]?.toLowerCase() || "quiz";
  const earned = Number(m[2]),
    possible = Number(m[3]);
  if (!Number.isFinite(possible) || possible <= 0 || earned > possible)
    return null;
  return {
    kind: kind[0].toUpperCase() + kind.slice(1),
    earned,
    possible,
    subject: m[4],
  };
}

export function freeSlot(
  date: string,
  now: number,
  slots: ClassSlot[],
  p: Planner,
) {
  const times = slots
    .filter((s) => s.day === new Date(date).getUTCDay())
    .map((s) => [schoolInstant(date, s.start), schoolInstant(date, s.end)]);
  for (const e of p.activities.items ?? []) {
    if (e.status === "Done") continue;
    const start = itemTime(e);
    let end = e.end
      ? schoolInstant(e.when.slice(0, 10), e.end)
      : start + 3600000;
    if (end <= start) end += 86400000;
    times.push([start, end]);
  }
  let cursor = Math.max(
    Math.ceil(now / 60000) * 60000,
    schoolInstant(date, "07:00"),
  );
  const limit = schoolInstant(date, "22:00");
  for (const [start, end] of times
    .sort((a, b) => a[0] - b[0])
    .concat([[limit, limit]])) {
    if (Math.min(start, limit) - cursor >= 15 * 60000)
      return [cursor, Math.min(start, limit)]
        .map((t) =>
          clockLabel(new Date(t + 28800000).toISOString().slice(11, 16)),
        )
        .join(" to ");
    cursor = Math.max(cursor, end);
  }
  return null;
}

function memoryCommand(raw: string, q: string, t: Tools) {
  const { memory } = t;
  if (
    /^(?:what do you remember(?: about me)?|show (?:my )?(?:memories|memory)|what do you know about me)$/.test(
      q,
    )
  ) {
    return [
      memory.name ? "I call you " + memory.name + "." : "",
      "Default focus time: " + memory.minutes + " minutes.",
      ...memory.facts.map((f, i) => i + 1 + ". " + f),
    ]
      .filter(Boolean)
      .join(" ")
      .slice(0, 1150);
  }
  if (/^forget /.test(q)) {
    const number = /^forget (?:memory )?(\d+)$/.exec(q);
    const all = /^forget (?:everything|all memories)$/.test(q);
    if (!all && (!number || !memory.facts[Number(number[1]) - 1]))
      return "Say forget memory followed by its number, or forget everything.";
    const i = Number(number?.[1]) - 1;
    t.propose({
      label: "Forget",
      detail: all ? "Clear all saved preferences and facts?" : memory.facts[i],
      run: async () => {
        t.remember(
          all
            ? defaultMemory
            : { ...memory, facts: memory.facts.filter((_, j) => j !== i) },
        );
        return "Memory updated on this laptop.";
      },
    });
    return "Review the memory to remove in chat.";
  }
  if (
    !/^(remember\b|call me\b|set my (?:default )?focus (?:duration|length|time)\b)/.test(
      q,
    )
  )
    return null;
  if (q === "remember" || q === "call me") return "What should I remember?";
  const fact = raw.replace(/^remember(?: that)?\s+/i, "");
  if (t.sensitive(fact) || !fact || fact.length > 160)
    return "Use a short, non-sensitive preference or goal under 160 characters.";
  const next = { ...memory };
  const name = /^(?:call me|my name is|i prefer to be called) (.+)$/i.exec(
    fact,
  );
  const length =
    /(?:default focus|focus duration|focus length|focus time|focus sessions?|i prefer(?=.*focus))\D{0,16}(\d+)\s*[- ]?min/i.exec(
      fact,
    );
  if (name) next.name = name[1].slice(0, 40);
  else if (length) {
    next.minutes = Number(length[1]);
    if (next.minutes < 1 || next.minutes > 180)
      return "Choose between 1 and 180 minutes.";
  } else {
    if (memory.facts.length >= 20)
      return "You have 20 saved memories. Remove one in settings first.";
    next.facts = [...new Set([...memory.facts, fact])];
  }
  t.propose({
    label: "Remember",
    detail: "Save in this browser only? " + fact,
    run: async () => {
      t.remember(next);
      return "Saved on this laptop.";
    },
  });
  return "Check the memory in chat before I save it.";
}

export async function deskCommand(
  text: string,
  t: Tools,
): Promise<Answer | null> {
  const raw = text
    .trim()
    .replace(/^(?:hey[, ]+)?(?:sera+|sarah?|sierra)[,.! ]+/i, "")
    .replace(
      /^(?:please\s+)?(?:(?:can|could|would) you\s+)?(?:please\s+)?/i,
      "",
    )
    .replace(/[.!?]+$/, "");
  const q = clean(raw),
    p = t.planner;
  const say = (reply: string): Answer => ({ reply, mood: "neutral" });
  const memory = memoryCommand(raw, q, t);
  if (memory) return say(memory);
  if (navigationTarget(q)) return null;
  if (/^(help|what can you do|commands|voice commands)$/.test(q))
    return say(
      "Try morning briefing, weekly report, what should I study, start a 25 minute focus session, find notes about calculus, or remember that I prefer 45 minute focus sessions.",
    );
  if (
    /^(?:good morning|morning|daily briefing|morning briefing|brief me|whats my day like|give me (?:a |my )?(?:daily |morning )?briefing)$/.test(
      q,
    )
  ) {
    return say(
      briefingText(
        p,
        t.memory.name,
        t.privacy ? null : await allowance(p.today).catch(() => null),
      ),
    );
  }
  if (/^(hi|hello|hey)$/.test(q) && t.memory.name)
    return say("Hey, " + t.memory.name + ". What are we working on?");
  if (
    /\b(weekly (?:life )?(?:report|recap|summary)|(?:this|last) week(?:s)? (?:report|summary|recap)|how did i do (?:this|last) week)\b/.test(
      q,
    ) &&
    !/^open /.test(q)
  ) {
    return say(await weekSummary(p, /last week/.test(q), t.privacy));
  }
  if (/^(?:remind me|set (?:a )?reminder)/.test(q)) {
    const entry = parseReminder(raw, p.today);
    if (
      !entry ||
      entry.title.length > 120 ||
      schoolInstant(entry.when.slice(0, 10), entry.when.slice(11)) <= Date.now()
    )
      return say(
        "Choose a future time, like “Remind me to bring my calculator tomorrow at 8 AM.”",
      );
    t.propose({
      online: true,
      label: "Add reminder",
      detail:
        entry.title +
        " · " +
        entry.when.replace("T", " ") +
        " Manila · one hour",
      run: async () => {
        if (
          schoolInstant(entry.when.slice(0, 10), entry.when.slice(11)) <=
          Date.now()
        )
          return "That time has passed. Choose a new time.";
        await saveActivity({
          ...entry,
          subject: "Personal",
          notes: "",
          category: "Reminder",
          link: "",
          lead: 0,
        });
        return "Added to Calendar. Keep the app open and enable notifications for an alert at the start.";
      },
    });
    return say(
      "Confirm the reminder in chat for " +
        entry.when.replace("T", " at ") +
        ".",
    );
  }
  if (
    /^(record|save|log|add) /.test(q) &&
    /score|quiz|activity|exam|out of|assignment|project|\d+\s*\//i.test(raw)
  ) {
    const parsed = parseScore(raw);
    if (!parsed)
      return say("Try “Record a quiz score of 18 out of 20 in Calculus 2.”");
    const courses = courseList(
      p.week.slots ?? [],
      await records<Book>("gradebooks"),
    );
    const c = courseFor(parsed.subject, courses);
    if (!c)
      return say(
        "Please repeat the score with the full course name from your schedule.",
      );
    const { kind, earned, possible } = parsed;
    const ref = doc(ownerCollection("gradebooks"), courseId(c.subject));
    const id = doc(ownerCollection("gradebooks")).id;
    const score = {
      id,
      kind,
      earned,
      possible,
      date: p.today,
      title: kind + " · " + p.today,
      created: Date.now(),
    };
    t.propose({
      online: true,
      label: "Save score",
      detail:
        c.title +
        " · " +
        kind +
        " · " +
        earned +
        "/" +
        possible +
        " · " +
        p.today,
      run: async () => {
        await setDoc(
          ref,
          { subject: c.subject, scores: { [id]: score } },
          { merge: true },
        );
        return "Score saved for " + c.title + ".";
      },
    });
    return say(
      "Confirm " +
        earned +
        " out of " +
        possible +
        " as a " +
        kind.toLowerCase() +
        " for " +
        c.title +
        " in chat.",
    );
  }
  if (
    /^(?:start|begin|set)\b/.test(q) &&
    /\b(?:focus|pomodoro|study (?:timer|session)|minutes? (?:timer|session))\b/.test(
      q,
    )
  ) {
    if (t.clock.round)
      return say(
        "A timer is already active. Open Focus to resume or reset it.",
      );
    if (/\b(?:hours?|seconds?)\b/.test(q) || /-\d|\d[.,]\d/.test(raw))
      return say("Use a whole number of minutes between 1 and 180.");
    const duration = /(\d+)\s*min/.exec(q);
    if (
      !duration &&
      (/\d/.test(q.split(/\b(?:for|on) /)[0]) || /\bminutes?\b/.test(q))
    )
      return say(
        "Please include the length in minutes, like “Start a 45 minute focus session.”",
      );
    const mins = Number(duration?.[1] ?? t.memory.minutes);
    if (!t.clock.ready || mins < 1 || mins > 180)
      return say("Choose a focus length of 1 to 180 minutes.");
    const target = /\b(?:for|on) (?!\d+\s*min)(.+)$/.exec(q)?.[1];
    const c = target
      ? courseFor(target, courseList(p.week.slots ?? [], {}))
      : null;
    if (target && !c)
      return say(
        "Please say the full subject name, or start a general focus session.",
      );
    t.clock.start(c?.subject ?? "Personal", mins);
    window.location.hash = "focus";
    return say(
      "Starting " +
        mins +
        " minutes of focus" +
        (c ? " for " + c.title : "") +
        ".",
    );
  }
  if (
    /^(pause|resume) (?:my |the )?(?:timer|focus|focus timer|study timer)$/.test(
      q,
    )
  ) {
    if (!t.clock.round) return say("There is no active timer.");
    if (!!t.clock.round.end === q.startsWith("pause")) t.clock.toggle();
    return say(q.startsWith("pause") ? "Paused." : "Resumed.");
  }
  if (
    /\b(?:daily budget|spending allowance|spending limit|budget|can i spend|daily allowance)\b/.test(
      q,
    )
  ) {
    const daily = await allowance(p.today);
    return say(
      daily === null
        ? "Set your next allowance date in Wallet Plan first."
        : "Your daily spending estimate is " + php(daily) + ".",
    );
  }
  if (
    /\b(free time|free slot|free period|when am i free|next break)\b/.test(q)
  ) {
    if (
      !p.week.slots ||
      !p.activities.items ||
      p.week.error ||
      p.activities.error
    )
      return say("Your timetable and calendar need to load first.");
    const tomorrow = dayShift(p.today, 1);
    const today = /tomorrow/.test(q)
      ? null
      : freeSlot(p.today, p.now, p.week.slots, p);
    const gap = today || freeSlot(tomorrow, p.now, p.week.slots, p);
    return say(
      gap
        ? "You’re free " + (today ? "today" : "tomorrow") + " from " + gap + "."
        : "No 15 minute openings left between 7 AM and 10 PM today or tomorrow.",
    );
  }
  if (
    /what should i study|suggest (?:a )?study|study next|struggling|weakest|below target|my grades|my standing|my lowest|which (?:subject|course).*improve/.test(
      q,
    ) &&
    !/^open /.test(q)
  ) {
    if (!p.week.slots || p.week.error)
      return say("The schedule is unavailable.");
    const courses = courseList(p.week.slots, await records<Book>("gradebooks"));
    if (/study/.test(q)) {
      if (
        !p.activities.items ||
        !p.outputs.items ||
        p.activities.error ||
        p.outputs.error
      )
        return say("Wait for Calendar and Outputs to finish loading.");
      const date = /tomorrow/.test(q) ? dayShift(p.today, 1) : p.today;
      const pick = suggest(
        date,
        p.now,
        p.week.slots,
        p.agenda,
        courses,
        "08:00",
        "21:00",
        t.memory.minutes,
      )[0];
      return say(
        pick
          ? pick.title +
              " at " +
              clockLabel(pick.start) +
              " for " +
              pick.minutes +
              " minutes. " +
              pick.reason +
              "."
          : "No matching block left. Try a shorter duration in Study plan.",
      );
    }
    const graded = courses
      .filter((c) => c.rate !== null)
      .sort((a, b) => a.rate! - b.rate!);
    const selected = /below target|improve|struggling/.test(q)
      ? graded.filter((c) => c.rate! < c.goal)
      : graded;
    return say(
      !graded.length
        ? "No scores recorded yet."
        : !selected.length
          ? "All scored courses meet their targets."
          : selected
              .slice(0, 3)
              .map(
                (c) =>
                  c.title +
                  " is at " +
                  Number(c.rate!.toFixed(1)) +
                  "%, target " +
                  c.goal +
                  "%.",
              )
              .join(" "),
    );
  }
  if (/\b(habits?|streaks?)\b/.test(q) && !/^open /.test(q)) {
    const habits = Object.values(await records<Habit>("habits")).filter(
      (h) => h.created <= p.today,
    );
    const missing = habits.filter((h) => !h.checks[p.today]);
    const best = habits
      .map((h) => ({ name: h.name, n: streak(h, p.today).current }))
      .sort((a, b) => b.n - a.n)[0];
    return say(
      !best
        ? "No habits saved."
        : /streak/.test(q)
          ? !best.n
            ? "No active streaks yet."
            : best.name +
              " has your longest active streak at " +
              best.n +
              (best.n === 1 ? " day." : " days.")
          : missing.length
            ? "Still open today: " +
              missing
                .slice(0, 5)
                .map((h) => h.name)
                .join(", ") +
              "."
            : "All habits checked off today.",
    );
  }
  if (
    /study time|how (?:much|long).*studied|how long did i study|productive|(?:completed|finished) (?:today|yesterday|this week|last week)|my attendance/.test(
      q,
    )
  ) {
    const lastWeek = /last week|previous week/.test(q);
    const from = lastWeek
      ? dayShift(monday(p.today), -7)
      : /week/.test(q)
        ? monday(p.today)
        : /yesterday/.test(q)
          ? dayShift(p.today, -1)
          : p.today;
    const through = lastWeek
      ? dayShift(from, 6)
      : /yesterday/.test(q)
        ? from
        : p.today;
    const period =
      from === through ? "on " + from : "from " + from + " through " + through;
    if (/attendance/.test(q)) {
      const marks = Object.values(
        await records<RecordRow>("attendance", from, through),
      ).filter((r) => r.mark !== "Excused");
      return say(
        marks.length
          ? "You attended " +
              marks.filter((r) => r.mark !== "Absent").length +
              " of " +
              marks.length +
              (marks.length === 1 ? " recorded class " : " recorded classes ") +
              period +
              "."
          : "No marked classes for that period.",
      );
    }
    const sessions = Object.values(
      await records<StudySession>("studySessions", from, through),
    );
    const finished = p.outputs.items?.filter(
      (o) =>
        o.status === "Done" &&
        o.completedOn &&
        o.completedOn >= from &&
        o.completedOn <= through,
    );
    return say(
      "You logged " +
        sessions.reduce((n, s) => n + s.minutes, 0) +
        " minutes of focus " +
        period +
        "." +
        (finished && !p.outputs.error
          ? " Outputs with completion dates in that period · " +
            finished.length +
            "."
          : ""),
    );
  }
  if (
    /^(?:find|search|show|read|quiz me|make|create|generate).*\bnotes?\b/.test(
      q,
    ) &&
    !/^show (my )?notes$/.test(q)
  ) {
    const term = clean(
      raw.replace(/^.*?\bnotes?\b\s*(?:about|on|for|called|titled)?\s*/i, ""),
    );
    const notes = Object.values(await records<Entry>("notes")).filter((n) =>
      clean(
        [n.title, n.subject, courseName(n.subject), n.body].join(" "),
      ).includes(term),
    );
    if (!notes.length) return say("No matching notes. Try a shorter phrase.");
    if (/^(?:quiz me|(?:make|create|generate).*\bquiz\b)/.test(q)) {
      if (!t.cloud)
        return say(
          "A note quiz needs Cloud AI. Enable it in settings, then review the excerpt before sending.",
        );
      if (!term || notes.length > 1)
        return say(
          "Name one specific note. Matches: " +
            notes
              .slice(0, 3)
              .map((n) => n.title)
              .join(", "),
        );
      const excerpt = notes[0].body.trim().slice(0, 520);
      if (!excerpt || t.sensitive(excerpt))
        return say("Choose a nonempty note without sensitive information.");
      t.propose({
        label: "Send to Gemini",
        detail:
          "Send only this note excerpt to Google to make a quiz? " + excerpt,
        online: true,
        run: (signal) => t.quiz(excerpt, signal),
      });
      return say("Review the excerpt in chat before sending it for a quiz.");
    }
    return say(
      "Found " +
        notes.length +
        ": " +
        notes
          .slice(0, 3)
          .map((n) => n.title)
          .join(", ") +
        ".",
    );
  }
  if (/my projects|project progress|project tasks/.test(q)) {
    const projects = Object.values(await records<Entry>("projects")).filter(
      (r) => r.status !== "Completed",
    );
    return say(
      projects.length
        ? projects
            .slice(0, 3)
            .map(
              (r) =>
                r.title +
                ": " +
                r.tasks.filter((s) => s.done).length +
                " of " +
                r.tasks.length +
                " tasks done.",
            )
            .join(" ")
        : "No open projects.",
    );
  }
  return null;
}
