"use client";

import { useEffect, useRef, useState } from "react";
import ActivityDialog, { accents, categoryOf, circle } from "@/components/ActivityDialog";
import ReminderBanner from "@/components/ReminderBanner";
import { ItemForm } from "@/components/PlannerItems";
import { itemKey, type Planner, type PlannerItem } from "@/hooks/usePlanner";

const glass = "rounded-2xl border border-emerald-500/25 bg-[#091914]/80 backdrop-blur-md";
const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const monthNames = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function utcDay(date: string) {
  return new Date(`${date}T12:00:00Z`);
}

function isoDay(date: Date) {
  return date.toISOString().slice(0, 10);
}

function moveDay(date: string, delta: number) {
  const result = utcDay(date);
  result.setUTCDate(result.getUTCDate() + delta);
  return isoDay(result);
}

function monthDate(year: number, month: number, day: number) {
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return isoDay(new Date(Date.UTC(year, month, Math.min(day, last))));
}

function minutes(time: string) {
  const [hour, minute] = time.split(":").map(Number);
  return hour * 60 + minute;
}

function timeDetails(item: PlannerItem) {
  const start = item.when.slice(11);
  if (item.kind === "output" || !item.end) {
    return { range: start, duration: item.kind === "output" ? "Due" : "" };
  }

  const duration = (minutes(item.end) - minutes(start) + 1440) % 1440;
  const hours = Math.floor(duration / 60);
  const rest = duration % 60;
  return {
    range: `${start} – ${item.end}${item.end < start ? " (+1 day)" : ""}`,
    duration: [hours && `${hours} hr`, rest && `${rest} min`].filter(Boolean).join(" "),
  };
}

function OutputDialog({ item, onClose }: { item: PlannerItem; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    return () => node?.close();
  }, []);
  return (
    <dialog ref={dialog} aria-label="Edit output deadline"
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      className="fixed inset-0 m-auto max-h-[90svh] w-[min(94vw,30rem)] overflow-y-auto rounded-2xl border border-emerald-500/35 bg-[#0A1C16] p-4 text-emerald-50 backdrop:bg-black/65">
      <ItemForm kind="output" original={item} onClose={onClose} />
    </dialog>
  );
}

export default function CalendarSection({ planner }: { planner: Planner }) {
  const [selected, setSelected] = useState(planner.today);
  const [search, setSearch] = useState("");
  const [editor, setEditor] = useState<{ date: string; item?: PlannerItem } | null>(null);

  const current = utcDay(selected);
  const year = current.getUTCFullYear();
  const month = current.getUTCMonth();
  const dayNumber = current.getUTCDate();

  const first = monthDate(year, month, 1);
  const offset = utcDay(first).getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const cells = Math.ceil((offset + daysInMonth) / 7) * 7;
  const needle = search.trim().toLowerCase();

  const matches = planner.agenda.filter((item) => [
    item.title, item.notes, item.subject, categoryOf(item), item.status,
  ].join(" ").toLowerCase().includes(needle));

  const byDay = new Map<string, PlannerItem[]>();
  for (const item of matches) {
    const date = item.when.slice(0, 10);
    const entries = byDay.get(date) ?? [];
    entries.push(item);
    byDay.set(date, entries);
  }

  const byHour = new Map<string, PlannerItem[]>();
  for (const item of byDay.get(selected) ?? []) {
    const hour = `${item.when.slice(11, 13)}:00`;
    const entries = byHour.get(hour) ?? [];
    entries.push(item);
    byHour.set(hour, entries);
  }

  function jump(date: string) {
    setSelected(date);
    setSearch("");
  }

  const years = new Set<number>();
  for (let y = year - 5; y <= year + 5; y++) years.add(y);
  for (const item of planner.agenda) years.add(Number(item.when.slice(0, 4)));

  const dateLabel = `${dayNumber} ${monthNames[month]}, ${year}`;
  const error = planner.activities.error || planner.outputs.error;
  const loading = planner.activities.items === null || planner.outputs.items === null;

  return (
    <section className="pointer-events-auto col-span-full min-w-0">
      <header className="relative z-20 mb-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Agenda &amp; Calendar</h1>
          <p className="mt-1 text-sm text-emerald-100/70">Here's what's on your agenda today.</p>
        </div>
        <div className="flex min-w-0 flex-1 items-center justify-end gap-3 sm:flex-none">
          <input type="search" aria-label="Search activities and outputs" value={search}
            placeholder="Search for some activities..."
            onChange={(event) => setSearch(event.target.value)}
            className="min-w-0 flex-1 rounded-full border border-emerald-500/25 bg-[#0D231C] px-4 py-3 text-sm sm:w-64" />
          <ReminderBanner planner={planner} bell onSelect={jump} />
        </div>
      </header>

      {error && <p role="alert" className="mb-3 text-sm text-amber-200">{error}</p>}

      {needle && (
        <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
          <span role="status">{matches.length} matching {matches.length === 1 ? "item" : "items"}</span>
          {Array.from(byDay.keys()).filter((date) => date !== selected).slice(0, 6).map((date) => (
            <button key={date} type="button" onClick={() => setSelected(date)}
              className="rounded-full border border-emerald-400/25 px-2 py-1">{date}</button>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <section aria-label="Monthly calendar" className={`${glass} min-w-0 p-3 sm:p-5 xl:col-span-8`}>
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex gap-2">
              <select aria-label="Month" value={month}
                onChange={(event) => setSelected(monthDate(year, Number(event.target.value), dayNumber))}
                className="rounded-lg bg-[#0D231C] px-2 py-2 text-sm">
                {monthNames.map((name, index) => <option key={name} value={index}>{name}</option>)}
              </select>
              <select aria-label="Year" value={year}
                onChange={(event) => setSelected(monthDate(Number(event.target.value), month, dayNumber))}
                className="rounded-lg bg-[#0D231C] px-2 py-2 text-sm">
                {[...years].sort((a, b) => a - b).map((y) => <option key={y}>{y}</option>)}
              </select>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" className={circle} aria-label="Previous month"
                onClick={() => setSelected(monthDate(year, month - 1, dayNumber))}>‹</button>
              <button type="button" className={circle} aria-label="Next month"
                onClick={() => setSelected(monthDate(year, month + 1, dayNumber))}>›</button>
              <button type="button" onClick={() => setEditor({ date: selected })}
                className="rounded-full bg-[#89f7be] px-3 py-2 text-sm font-semibold text-[#072519]">
                + New Activity
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
            {dayNames.map((name) => (
              <div key={name} className="pb-2 text-center text-[11px] text-emerald-100/65">
                <span className="hidden lg:inline">{name}</span>
                <abbr className="no-underline lg:hidden" title={name}>{name.slice(0, 3)}</abbr>
              </div>
            ))}
            {Array.from({ length: cells }, (_, index) => {
              const date = moveDay(first, index - offset);
              const entries = byDay.get(date) ?? [];
              const selectedDay = date === selected;
              const outside = date.slice(0, 7) !== first.slice(0, 7);

              return (
                <div key={date} data-day={outside ? "outside" : "current"}
                  className={`group relative min-h-[98px] min-w-0 rounded-xl border transition-all ${
                    selectedDay
                      ? "border-dashed border-emerald-400 bg-[radial-gradient(ellipse_at_top_left,rgba(16,185,129,.32),#091914)] shadow-[0_0_20px_rgba(16,185,129,.25)]"
                      : "border-emerald-500/15 bg-[#081711]/60 hover:border-emerald-400/45"
                  }`}>
                  <button type="button" aria-pressed={selectedDay}
                    aria-current={date === planner.today ? "date" : undefined}
                    aria-label={`${date}, ${entries.length} matching items`}
                    onClick={() => setSelected(date)}
                    className="flex h-full min-h-[98px] w-full cursor-pointer flex-col items-stretch rounded-xl p-1 text-left sm:p-2.5">
                    <span className={`mb-2 text-sm ${outside ? "text-emerald-100/40" : "text-emerald-50"}`}>
                      {Number(date.slice(8))}
                    </span>
                    {entries.slice(0, 3).map((item) => (
                      <span key={itemKey(item)} title={item.title} className="flex min-w-0 items-center gap-1 py-px">
                        <span className="size-1.5 shrink-0 rounded-full"
                          style={{ background: accents[categoryOf(item)] }} />
                        <span className="truncate text-[10px] leading-tight sm:text-[11px]">{item.title}</span>
                      </span>
                    ))}
                    {entries.length > 3 && <span className="text-[10px] text-emerald-200">+{entries.length - 3} more</span>}
                  </button>
                  <button type="button" aria-label={`Add activity on ${date}`}
                    onClick={() => { setSelected(date); setEditor({ date }); }}
                    className="absolute top-0.5 right-0.5 rounded-md bg-[#123327] px-1 text-xs text-emerald-200 opacity-0 group-hover:opacity-100 focus:opacity-100 sm:top-1 sm:right-1">
                    +
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        <aside className={`${glass} min-w-0 self-start p-4 xl:col-span-4`}>
          <header className="mb-5 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-xl font-semibold">Scheduled</h2>
              <p className="text-sm text-emerald-100/70">{dateLabel}</p>
            </div>
            <div className="flex gap-1">
              <button type="button" title="Jump to Today" aria-label="Jump to Today" className={circle}
                onClick={() => setSelected(planner.today)}>
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                  <rect x="3" y="5" width="18" height="16" rx="3" />
                  <path d="M7 2v6m10-6v6M3 11h18m-13 5h4" />
                </svg>
              </button>
              <button type="button" aria-label="Previous day" className={circle}
                onClick={() => setSelected(moveDay(selected, -1))}>‹</button>
              <button type="button" aria-label="Next day" className={circle}
                onClick={() => setSelected(moveDay(selected, 1))}>›</button>
            </div>
          </header>

          {!byHour.size && (
            <p className="text-sm text-emerald-100/65">
              {loading ? "Loading agenda…" : needle ? "No matches on this day." : "Nothing scheduled for this day."}
            </p>
          )}
          {Array.from(byHour, ([hour, entries]) => (
            <section key={hour} className="mb-4 last:mb-0">
              <h3 className="mb-2 flex items-center gap-2 font-mono text-xs text-emerald-100/65">
                {hour}<span className="h-px flex-1 bg-emerald-300/15" />
              </h3>
              <div className="grid gap-2">
                {entries.map((item) => {
                  const category = categoryOf(item);
                  const { range, duration } = timeDetails(item);
                  return (
                    <article key={itemKey(item)}
                      className="relative rounded-xl border border-emerald-500/20 bg-[#0D231C]/90 p-3.5 transition hover:border-emerald-400/50">
                      <div className="mb-3 h-1 w-full rounded-full" style={{ background: accents[category] }} />
                      <p className="text-xs text-emerald-100/70">{category}</p>
                      <h4 className="mt-1 break-words font-bold text-white">
                        <button type="button" className="text-left after:absolute after:inset-0 after:rounded-xl"
                          aria-label={`Edit ${item.title}`}
                          onClick={() => setEditor({ date: selected, item })}>{item.title}</button>
                      </h4>
                      {item.notes && <p className="mt-1 line-clamp-3 break-words text-sm text-emerald-100/70">{item.notes}</p>}
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-1 text-xs">
                        <span className="flex items-center gap-1.5">
                          <svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" aria-hidden="true">
                            <circle cx="10" cy="10" r="8" /><path d="M10 5v5l3 2" />
                          </svg>
                          {range}
                        </span>
                        <span className="text-emerald-100/65">{duration}</span>
                      </div>
                      {(item.link || item.kind === "output") && (
                        <div className="mt-3 flex flex-wrap gap-1.5 text-xs">
                          {item.link && <a href={item.link} target="_blank" rel="noopener noreferrer"
                            className="relative z-10 rounded-full bg-emerald-300/15 px-2 py-1 text-emerald-200">
                            Meet / Submission Link ↗
                          </a>}
                          {item.kind === "output" && <>
                            <span className="rounded-full bg-amber-300/10 px-2 py-1 text-amber-200">{item.subject}</span>
                            <span className="rounded-full border border-emerald-300/20 px-2 py-1">{item.status || "—"}</span>
                          </>}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            </section>
          ))}
        </aside>
      </div>

      {editor && (editor.item?.kind === "output"
        ? <OutputDialog item={editor.item} onClose={() => setEditor(null)} />
        : <ActivityDialog date={editor.date} item={editor.item} onClose={() => setEditor(null)} />)}
    </section>
  );
}