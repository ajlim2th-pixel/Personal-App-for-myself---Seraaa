import { schoolDate, schoolInstant, type ClassSlot } from "@/data/schedule";
import type { PlannerItem } from "@/hooks/usePlanner";
import { courseId, courseName } from "./courses";
import { standing, type Score } from "./grading";

export type StudySession = {
  subject: string;
  minutes: number;
  date: string;
  finished: number;
};
export type Habit = {
  name: string;
  created: string;
  checks: Record<string, boolean>;
};
export type StudyCourse = {
  subject: string;
  title: string;
  rate: number | null;
  goal: number;
};
export type Suggestion = {
  start: string;
  end: string;
  subject: string;
  title: string;
  reason: string;
  minutes: number;
};
export const dayShift = (date: string, n: number) =>
  schoolDate(schoolInstant(date) + n * 86400000);

export function courseList(
  slots: ClassSlot[],
  books: Record<
    string,
    {
      policy?: import("./grading").Policy;
      name?: string;
      goal?: number;
      scores?: Record<string, Score>;
    }
  >,
) {
  return [...new Map(slots.map((s) => [courseId(s.subject), s.subject]))].map(
    ([id, subject]) => {
      const book = books[id];
      const result = standing(Object.values(book?.scores ?? {}), book?.policy);
      return {
        subject,
        title: book?.name || courseName(subject),
        rate: result.coverage ? result.value : null,
        goal: book?.goal ?? 80,
      };
    },
  );
}

export function streak(habit: Habit, today: string) {
  const days = Object.keys(habit.checks)
    .filter((d) => habit.checks[d] && d <= today && d >= habit.created)
    .sort();
  let run = 0,
    best = 0,
    prior = "";
  for (const d of days) {
    run = prior && dayShift(prior, 1) === d ? run + 1 : 1;
    best = Math.max(best, run);
    prior = d;
  }
  return { current: prior >= dayShift(today, -1) ? run : 0, best };
}
export function completion(habits: Habit[], date: string) {
  const active = habits.filter((h) => h.created <= date);
  const done = active.filter((h) => h.checks[date]).length;
  return {
    done,
    total: active.length,
    rate: active.length ? done / active.length : 0,
  };
}
export function formatMinutes(n: number) {
  return n < 60
    ? n + "m"
    : Math.floor(n / 60) + "h" + (n % 60 ? " " + (n % 60) + "m" : "");
}
const minute = 60000;
const hhmm = (time: number) =>
  new Date(time + 480 * minute).toISOString().slice(11, 16);
const instant = (item: PlannerItem) =>
  schoolInstant(item.when.slice(0, 10), item.when.slice(11));

// All planning windows are in Manila time. Merge overlaps by advancing the cursor.
export function suggest(
  date: string,
  now: number,
  slots: ClassSlot[],
  agenda: PlannerItem[],
  courses: StudyCourse[],
  from: string,
  until: string,
  length: number,
) {
  const limit = schoolInstant(date, until);
  const day = new Date(date).getUTCDay();
  const busy = slots
    .filter((s) => s.day === day)
    .map((s) => [schoolInstant(date, s.start), schoolInstant(date, s.end)]);
  const reserved = new Set<string>();
  for (const event of agenda) {
    if (event.kind !== "activity" || event.status === "Done") continue;
    const start = instant(event);
    let end = event.end
      ? schoolInstant(event.when.slice(0, 10), event.end)
      : start + 60 * minute;
    if (end <= start) end += 86400000;
    busy.push([start, end]);
    if (event.when.startsWith(date) && event.title.startsWith("Study · "))
      reserved.add(event.title);
  }
  const gaps: number[][] = [];
  let cursor = Math.max(
    schoolInstant(date, from),
    Math.ceil(now / (5 * minute)) * 5 * minute,
  );
  for (const [a, b] of busy.sort((x, y) => x[0] - y[0])) {
    const start = a - 10 * minute;
    if (start >= limit) break;
    if (start > cursor) gaps.push([cursor, start]);
    cursor = Math.max(cursor, b + 10 * minute);
  }
  if (cursor < limit) gaps.push([cursor, limit]);
  const outputs = agenda
    .filter((i) => i.kind === "output" && i.status !== "Done")
    .sort((a, b) => instant(a) - instant(b));
  const ranked = [...courses].sort(
    (a, b) =>
      (b.rate === null ? 0 : b.goal - b.rate) -
      (a.rate === null ? 0 : a.goal - a.rate),
  );
  const suggestions: Suggestion[] = [];
  const used = new Set(reserved);
  for (const [a, b] of gaps) {
    for (
      let start = a;
      start + length * minute <= b && suggestions.length < 4;
      start += (length + 10) * minute
    ) {
      const end = start + length * minute;
      const options = outputs
        .filter((o) => instant(o) >= end || instant(o) <= now)
        .map((o) => ({
          subject: o.subject,
          title: ("Study · " + o.title).slice(0, 120),
          reason:
            instant(o) <= now
              ? "Overdue output"
              : "Due " + o.when.replace("T", " · "),
          priority: instant(o) <= end + 48 * 60 * minute ? 0 : 2,
        }));
      for (const c of ranked) {
        const weak = c.rate !== null && c.rate < c.goal;
        options.push({
          subject: c.subject,
          title: ("Study · Review " + c.title).slice(0, 120),
          reason: weak
            ? Number(c.rate!.toFixed(1)) + "% standing · " + c.goal + "% target"
            : "Course review",
          priority: weak ? 1 : 3,
        });
      }
      const pick = options
        .sort((a, b) => a.priority - b.priority)
        .find((p) => !used.has(p.title));
      if (!pick) break;
      used.add(pick.title);
      suggestions.push({
        ...pick,
        start: hhmm(start),
        end: hhmm(end),
        minutes: length,
      });
    }
  }
  return suggestions;
}
