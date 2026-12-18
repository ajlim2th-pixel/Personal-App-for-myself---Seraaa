import { dayShift, completion, type Habit, type StudySession } from "./study";
import { monthlyTotals } from "./budget";
import type { Book } from "@/components/GradesSection";
import type { RecordRow } from "@/components/AttendanceSection";
import type { PlannerItem } from "@/hooks/usePlanner";
import type { FinanceEntry } from "@/hooks/useFinance";

export const monday = (date: string) =>
  dayShift(date, -((new Date(date).getUTCDay() + 6) % 7));
export type WeekData = {
  finance: FinanceEntry[];
  attendance: RecordRow[];
  sessions: StudySession[];
  habits: Habit[];
  books: Book[];
  outputs: PlannerItem[];
};

export function summarize(data: WeekData, start: string, end: string) {
  const inside = (date: string) => date >= start && date <= end;
  const money = monthlyTotals(data.finance.filter((r) => inside(r.date)));
  const due = data.outputs.filter((o) => inside(o.when.slice(0, 10)));
  const done = due.filter((o) => o.status === "Done").length;
  const finished = data.outputs.filter(
    (o) => o.status === "Done" && o.completedOn && inside(o.completedOn),
  ).length;
  const marks = data.attendance.filter(
    (a) => inside(a.date) && a.mark !== "Excused" && a.mark !== "Cancelled",
  );
  const attended = marks.filter(
    (a) => a.mark === "Present" || a.mark === "Late",
  ).length;
  const scores = data.books
    .flatMap((b) => Object.values(b.scores ?? {}))
    .filter((s) => inside(s.date) && s.possible > 0);
  const average = scores.length
    ? scores.reduce((n, s) => n + (100 * s.earned) / s.possible, 0) /
      scores.length
    : null;
  const sessions = data.sessions.filter((s) => inside(s.date));
  const minutes = sessions.reduce((n, s) => n + s.minutes, 0);
  const byCourse = new Map<string, number>();
  for (const s of sessions)
    byCourse.set(s.subject, (byCourse.get(s.subject) ?? 0) + s.minutes);
  const daily = Array.from({ length: 7 }, (_, i) => {
    const date = dayShift(start, i);
    const habits = inside(date)
      ? completion(data.habits, date)
      : { total: 0, done: 0 };
    return {
      date,
      habits,
      minutes: sessions
        .filter((s) => s.date === date)
        .reduce((n, s) => n + s.minutes, 0),
    };
  });
  const possible = daily.reduce((n, d) => n + d.habits.total, 0);
  const checked = daily.reduce((n, d) => n + d.habits.done, 0);
  return {
    start,
    end,
    money,
    net: money.income - money.spent,
    due,
    done,
    finished,
    attended,
    marked: marks.length,
    average,
    assessments: scores.length,
    minutes,
    sessionCount: sessions.length,
    byCourse: [...byCourse].sort((a, b) => b[1] - a[1]),
    daily,
    possible,
    checked,
  };
}

export function highlights(w: ReturnType<typeof summarize>) {
  const parts: string[] = [];
  if (w.minutes)
    parts.push(
      "You studied for " +
        w.minutes +
        " minutes over " +
        w.sessionCount +
        " focus " +
        (w.sessionCount === 1 ? "session" : "sessions") +
        ".",
    );
  if (w.due.length === 1)
    parts.push(
      w.done
        ? "The one output due is marked done."
        : "One output is still unfinished.",
    );
  else if (w.due.length)
    parts.push(
      "You marked " +
        w.done +
        " of " +
        w.due.length +
        " outputs due in this period as done.",
    );
  else if (w.finished)
    parts.push(
      "You completed " +
        w.finished +
        (w.finished === 1 ? " output." : " outputs."),
    );
  if (w.possible === 1)
    parts.push(
      w.checked ? "Your habit is checked off." : "One habit check-in is open.",
    );
  else if (w.possible)
    parts.push(
      "You completed " + w.checked + " of " + w.possible + " habit check-ins.",
    );
  if (w.marked === 1)
    parts.push(
      w.attended
        ? "You attended the one recorded class."
        : "You missed the one recorded class.",
    );
  else if (w.marked)
    parts.push(
      "You attended " + w.attended + " of " + w.marked + " marked classes.",
    );
  if (w.average !== null)
    parts.push(
      "Your recorded scores averaged " + Number(w.average.toFixed(1)) + "%.",
    );
  return parts;
}
