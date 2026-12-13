"use client";

import { useState } from "react";

import ActivityDialog from "@/components/ActivityDialog";
import { PlannerPanel } from "@/components/PlannerItems";

import {
  clockLabel,
  weekdays,
} from "@/data/schedule";

import {
  php,
  useFinance,
  walletIds,
  walletNames,
} from "@/hooks/useFinance";

import {
  itemKey,
  itemTime,
  type Planner,
  type PlannerItem,
} from "@/hooks/usePlanner";

function SummaryList({
  items,
  loading,
  error,
  empty,
}: {
  items: PlannerItem[];
  loading: boolean;
  error: string;
  empty: string;
}) {
  return (
    <>
      {error && (
        <p
          role="alert"
          className="text-sm text-amber-200"
        >
          {error}
        </p>
      )}

      {!items.length && (
        <p className="text-sm text-emerald-100/70">
          {loading ? "Loading…" : empty}
        </p>
      )}

      <ul className="divide-y divide-emerald-300/15">
        {items.map((item) => (
          <li
            key={itemKey(item)}
            className="py-3 first:pt-0 last:pb-0"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="break-words font-semibold">
                {item.title}
              </p>

              <span className="text-xs text-emerald-200/80">
                {item.kind === "output"
                  ? item.subject
                  : item.category}
              </span>
            </div>

            <p className="mt-1 text-sm text-emerald-100/70">
              {item.when.slice(0, 10)}
              {" · "}
              {clockLabel(item.when.slice(11))}

              {item.status === "Ongoing" && " · Ongoing"}
            </p>
          </li>
        ))}
      </ul>
    </>
  );
}

function TodaySchedule({
  planner,
}: {
  planner: Planner;
}) {
  const { slots, error } = planner.week;

  // planner.today is already calculated in Philippine time.
  const day = new Date(
    planner.today + "T00:00:00Z",
  ).getUTCDay();

  const classes =
    slots?.filter((slot) => slot.day === day) ?? [];

  return (
    <PlannerPanel
      view="Schedule"
      title="Today's Schedule"
      compact
      width="col-span-5"
    >
      <p className="metric-label">
        {weekdays[day]}
      </p>

      {error ? (
        <p
          role="alert"
          className="text-sm text-amber-200"
        >
          {error}
        </p>
      ) : !slots ? (
        <p
          role="status"
          className="text-sm text-emerald-100/70"
        >
          Loading classes…
        </p>
      ) : classes.length === 0 ? (
        <p className="text-sm text-emerald-100/70">
          {day === 6
            ? "Free / Study Day"
            : "No classes scheduled today."}
        </p>
      ) : (
        <ul className="divide-y divide-emerald-300/15">
          {classes.map((slot) => (
            <li
              key={slot.id}
              className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0"
            >
              <span className="font-semibold">
                {slot.subject}
              </span>

              <span className="whitespace-nowrap text-sm tabular-nums text-emerald-100/80">
                {clockLabel(slot.start)}
                {" – "}
                {clockLabel(slot.end)}
              </span>
            </li>
          ))}
        </ul>
      )}

      <a
        href="#schedule"
        className="mt-auto text-sm text-emerald-200 underline"
      >
        View full week
      </a>
    </PlannerPanel>
  );
}

export default function OverviewSummary({
  planner,
}: {
  planner: Planner;
}) {
  const finance = useFinance(false);

  const [adding, setAdding] = useState(false);

  const upcoming = planner.agenda.filter(
    (item) =>
      item.status !== "Done" &&
      itemTime(item) >= planner.now,
  );

  const outputs = planner.outputs.items ?? [];

  const deadlines = upcoming.filter(
    (item) => item.kind === "output",
  );

  const ongoing = outputs.filter(
    (item) => item.status === "Ongoing",
  ).length;

  const overdue = outputs.filter(
    (item) =>
      item.status !== "Done" &&
      itemTime(item) < planner.now,
  ).length;

  return (
    <>
      {/* Expenses and Net Worth */}

      <PlannerPanel
        view="Expenses"
        title="Expenses & Net Worth"
        compact
        width="col-span-7"
      >
        <div>
          <p className="metric-label">
            Overall net worth
          </p>

          <p className="mt-1 break-all text-4xl font-semibold tracking-tight text-emerald-100 tabular-nums">
            {finance.netWorth === null
              ? "—"
              : php(finance.netWorth)}
          </p>
        </div>

        <dl className="grid grid-cols-2 gap-x-4 gap-y-5">
          {walletIds.map((id) => (
            <div
              key={id}
              className="min-w-0 border-l border-emerald-300/35 pl-3"
            >
              <dt className="text-xs text-emerald-100/70">
                {id === "spaylaterPayable"
                  ? "SPayLater · Amount to pay"
                  : walletNames[id]}
              </dt>

              <dd className="mt-1 break-all text-lg font-semibold tabular-nums">
                {finance.balances
                  ? php(finance.balances[id])
                  : "—"}
              </dd>
            </div>
          ))}
        </dl>

        {finance.balanceError ? (
          <p
            role="alert"
            className="text-sm text-amber-200"
          >
            {finance.balanceError}
          </p>
        ) : (
          finance.cached &&
          finance.balances && (
            <p className="text-xs text-emerald-100/65">
              Showing cached balances.
            </p>
          )
        )}
      </PlannerPanel>

      {/* Calendar and Reminders */}

      <PlannerPanel
        view="Calendar"
        title="Calendar & Reminders"
        compact
        width="col-span-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="metric-label">
            Next on your calendar
          </p>

          <button
            type="button"
            onClick={() => setAdding(true)}
            className="rounded-full border border-emerald-400/30 px-3 py-1.5 text-xs text-emerald-200 hover:bg-emerald-400/10"
          >
            + Activity
          </button>
        </div>

        <SummaryList
          items={upcoming.slice(0, 3)}
          loading={
            planner.outputs.items === null ||
            planner.activities.items === null
          }
          error={
            planner.activities.error ||
            planner.outputs.error
          }
          empty="No upcoming activities or deadlines."
        />
      </PlannerPanel>

      {/* Today's complete schedule */}

      <TodaySchedule planner={planner} />

      {/* Outputs and Deadlines */}

      <PlannerPanel
        view="Outputs"
        title="Outputs & Deadlines"
        compact
        width="col-span-7"
      >
        <dl className="grid grid-cols-2 gap-3">
          <div>
            <dt className="metric-label">
              Ongoing
            </dt>

            <dd className="mt-1 text-2xl font-semibold">
              {planner.outputs.items === null
                ? "—"
                : ongoing}
            </dd>
          </div>

          <div>
            <dt className="metric-label">
              Overdue
            </dt>

            <dd
              className={`mt-1 text-2xl font-semibold ${
                overdue ? "text-amber-200" : ""
              }`}
            >
              {planner.outputs.items === null
                ? "—"
                : overdue}
            </dd>
          </div>
        </dl>

        <p className="metric-label">
          Upcoming deadlines
        </p>

        <SummaryList
          items={deadlines.slice(0, 3)}
          loading={planner.outputs.items === null}
          error={planner.outputs.error}
          empty="No upcoming deadlines."
        />
      </PlannerPanel>

      {/* Calendar quick-add modal */}

      {adding && (
        <div className="pointer-events-auto">
          <ActivityDialog
            date={planner.today}
            onClose={() => setAdding(false)}
          />
        </div>
      )}
    </>
  );
}