"use client";

import { useState } from "react";
import ScheduleSection from "@/components/ScheduleSection";
import { clockLabel, schoolInstant, weekdays, type ClassSlot } from "@/data/schedule";
import type { Planner } from "@/hooks/usePlanner";

const weekdayOrder = [1, 2, 3, 4, 5, 6];
const hourHeight = 64;

const subjectColors: Record<string, string> = {
  "CPE 104L": "#a30d2a",
  "COE 104": "#3b3035",
  "COE 105L": "#a30d2a",
  "AE 101": "#3b3035",
  "CPE 103": "#3b3035",
  "RPH-101": "#86283f",
  "CPE 105L": "#86283f",
  "COE 105": "#5c1425",
  "STS 101": "#a30d2a",
};

function minutes(time: string) {
  const [hour, minute] = time.split(":").map(Number);
  return hour * 60 + minute;
}

function hourLabel(hour: number) {
  return `${hour % 12 || 12} ${hour % 24 < 12 ? "AM" : "PM"}`;
}

interface PositionedClass {
  slot: ClassSlot;
  lane: number;
  laneCount: number;
}

// Overlapping classes share the day column. Classes that only touch at
// their endpoints each get the full width.
function positionDay(slots: ClassSlot[]): PositionedClass[] {
  const sorted = [...slots].sort(
    (a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end),
  );
  const result: PositionedClass[] = [];
  let group: { slot: ClassSlot; lane: number }[] = [];
  let laneEnds: number[] = [];
  let groupEnd = -1;

  function finishGroup() {
    for (const entry of group) {
      result.push({ ...entry, laneCount: laneEnds.length });
    }
    group = [];
    laneEnds = [];
    groupEnd = -1;
  }

  for (const slot of sorted) {
    const start = minutes(slot.start);
    const end = minutes(slot.end);
    if (start >= groupEnd && group.length) finishGroup();

    const available = laneEnds.findIndex((laneEnd) => laneEnd <= start);
    const lane = available === -1 ? laneEnds.length : available;

    laneEnds[lane] = end;
    groupEnd = Math.max(groupEnd, end);
    group.push({ slot, lane });
  }
  finishGroup();

  return result;
}

export default function WeeklyTimetable({ planner }: { planner: Planner }) {
  const [managing, setManaging] = useState(false);
  const { slots, error } = planner.week;
  const classes = slots ?? [];

  // Match the reference's 7 AM–8 PM scale. Extend it if the owner adds
  // an earlier or later class. Include Sunday whenever it has a class.
  const startHour = Math.floor(
    Math.min(7 * 60, ...classes.map((slot) => minutes(slot.start))) / 60,
  );
  const endHour = Math.ceil(
    Math.max(20 * 60, ...classes.map((slot) => minutes(slot.end))) / 60,
  );
  const days = classes.some((slot) => slot.day === 0)
    ? [...weekdayOrder, 0]
    : weekdayOrder;
  const height = (endHour - startHour) * hourHeight;
  const hours = Array.from({ length: endHour - startHour }, (_, i) => startHour + i);
  const today = new Date(`${planner.today}T00:00:00Z`).getUTCDay();
  const nowMinutes = (planner.now - schoolInstant(planner.today)) / 60000;

  return (
    <article className="glass-card pointer-events-auto col-span-full">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">My weekly schedule</h2>
          <p className="mt-1 text-sm text-emerald-100/70">Class times in Manila</p>
        </div>

        <button
          type="button"
          aria-expanded={managing}
          aria-controls="class-management"
          onClick={() => setManaging((value) => !value)}
          className="rounded-xl border border-emerald-300/25 px-4 py-2 text-sm font-medium text-emerald-100 hover:bg-emerald-300/10"
        >
          {managing ? "Close class editor" : "Manage classes"}
        </button>
      </header>

      {error && <p role="alert" className="text-sm text-amber-200">{error}</p>}
      {!slots && !error && (
        <p role="status" className="text-sm text-emerald-100/70">Loading your schedule…</p>
      )}

      {slots && (
        <div
          role="region"
          aria-label="Weekly class timetable, scroll horizontally on small screens"
          tabIndex={0}
          className="overflow-x-auto rounded-xl border border-emerald-300/20 bg-[#06120e]"
        >
          <table
            className="w-full table-fixed border-separate border-spacing-0"
            style={{ minWidth: 68 + days.length * 135 }}
          >
            <caption className="sr-only">
              Weekly class meetings, arranged by Manila time and weekday
            </caption>

            <colgroup>
              <col style={{ width: 68 }} />
              {days.map((day) => <col key={day} />)}
            </colgroup>

            <thead>
              <tr className="bg-[#10251b] text-sm text-emerald-100">
                <th scope="col" className="sticky left-0 z-20 bg-[#10251b] py-3">Time</th>
                {days.map((day) => (
                  <th
                    scope="col"
                    key={day}
                    className={`border-l border-emerald-300/10 py-3 ${
                      day === today ? "text-[#89f7be]" : ""
                    }`}
                  >
                    <abbr className="no-underline" title={weekdays[day]}>
                      {weekdays[day].slice(0, 3)}
                    </abbr>
                  </th>
                ))}
              </tr>
            </thead>

            <tbody>
              <tr>
                <td className="sticky left-0 z-10 bg-[#091a13] p-0 align-top">
                  <div className="relative" style={{ height }}>
                    {hours.map((hour) => (
                      <span
                        key={hour}
                        className="absolute inset-x-0 border-t border-emerald-300/15 px-2 pt-1 text-right font-mono text-xs text-emerald-100/70"
                        style={{ top: (hour - startHour) * hourHeight }}
                      >
                        {hourLabel(hour)}
                      </span>
                    ))}
                  </div>
                </td>

                {days.map((day) => {
                  const entries = positionDay(classes.filter((slot) => slot.day === day));
                  const showNow = day === today &&
                    nowMinutes >= startHour * 60 && nowMinutes < endHour * 60;

                  return (
                    <td key={day} className="border-l border-emerald-300/15 p-0 align-top">
                      <div
                        className="relative"
                        style={{
                          height,
                          backgroundImage:
                            "linear-gradient(to bottom, rgba(121,220,167,.18) 1px, transparent 1px)," +
                            "linear-gradient(to bottom, rgba(121,220,167,.055) 1px, transparent 1px)",
                          backgroundSize: `100% ${hourHeight}px, 100% ${hourHeight / 2}px`,
                        }}
                      >
                        {entries.length === 0 && (
                          <p className="px-2 pt-3 text-center text-xs text-emerald-100/55">
                            {day === 6 ? "Free / Study Day" : "No classes"}
                          </p>
                        )}

                        {entries.map(({ slot, lane, laneCount }) => {
                          const start = minutes(slot.start);
                          const duration = minutes(slot.end) - start;
                          const current = day === today &&
                            nowMinutes >= start && nowMinutes < start + duration;
                          const description =
                            `${slot.subject}${slot.section ? ` · ${slot.section}` : ""}` +
                            ` · ${clockLabel(slot.start)} – ${clockLabel(slot.end)}`;

                          return (
                            <div
                              key={slot.id}
                              title={description}
                              aria-label={description}
                              className={`absolute overflow-hidden rounded-md border border-white/15 px-2 py-1 text-white ${
                                current ? "ring-2 ring-inset ring-emerald-200" : ""
                              }`}
                              style={{
                                top: ((start - startHour * 60) / 60) * hourHeight + 1,
                                height: Math.max(1, (duration / 60) * hourHeight - 2),
                                left: `calc(${lane * 100 / laneCount}% + 2px)`,
                                width: `calc(${100 / laneCount}% - 4px)`,
                                backgroundColor: subjectColors[slot.subject] ?? "#28594c",
                              }}
                            >
                              <p className="truncate text-sm font-bold leading-tight">{slot.subject}</p>
                              {slot.section && (
                                <p className="truncate text-xs leading-tight text-white/90">{slot.section}</p>
                              )}
                              <p className="mt-0.5 text-[11px] leading-tight text-white/90">
                                {clockLabel(slot.start)} – {clockLabel(slot.end)}
                              </p>
                            </div>
                          );
                        })}

                        {showNow && (
                          <div
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-x-0 z-10 h-0.5 bg-[#89f7be]"
                            style={{ top: ((nowMinutes - startHour * 60) / 60) * hourHeight }}
                          />
                        )}
                      </div>
                    </td>
                  );
                })}
              </tr>
            </tbody>
          </table>
        </div>
      )}

      <div id="class-management" hidden={!managing}>
        {managing && <ScheduleSection planner={planner} />}
      </div>
    </article>
  );
}