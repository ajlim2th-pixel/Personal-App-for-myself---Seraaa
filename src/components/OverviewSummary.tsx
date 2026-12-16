"use client";

import type { ReactNode } from "react";

import {
  SectionIcon,
  type View,
} from "@/components/FloatingNav";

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

/*
  Informational Overview card.
  No links, arrows or navigation handlers.
*/

function Card({
  view,
  title,
  children,
}: {
  view: View;
  title: string;
  children: ReactNode;
}) {
  const wide =
    view === "Expenses" ||
    view === "Outputs";

  return (
    <article data-card={view}
      className={
        "glass-card pointer-events-auto " +
        (
          wide
            ? "col-span-7"
            : "col-span-5"
        )
      }
    >
      <div className="card-head">
        <span className="card-icon">
          <SectionIcon
            view={view}
            size={21}
          />
        </span>

        <h2 className="text-lg font-semibold">
          {title}
        </h2>
      </div>

      {children}
    </article>
  );
}

/*
  Shared read-only calendar and output list.
*/

function Summary({
  items,
  loading,
  error,
}: {
  items: PlannerItem[];
  loading: boolean;
  error: string;
}) {
  return (
    <>
      {error && (
        <p
          role="alert"
          className="text-amber-200"
        >
          {error}
        </p>
      )}

      {!items.length && !error && (
        <p>
          {loading
            ? "Loading…"
            : "Nothing upcoming."}
        </p>
      )}

      <ul className="divide-y divide-emerald-300/15">
        {items.slice(0, 3).map((item) => (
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
              {clockLabel(
                item.when.slice(11),
              )}

              {item.status === "Ongoing" &&
                " · Ongoing"}
            </p>
          </li>
        ))}
      </ul>
    </>
  );
}

export default function OverviewSummary({
  planner, hidden,
}: {
  hidden: boolean;
  planner: Planner;
}) {
  const finance = useFinance(false);

  const {
    week,
    outputs,
    activities,
    agenda,
    now,
    today,
  } = planner;

  const day = new Date(
    today + "T00:00:00Z",
  ).getUTCDay();

  const classes = week.slots
    ?.filter(
      (slot) => slot.day === day,
    )
    .sort((a, b) =>
      a.start.localeCompare(b.start),
    );

  const upcoming = agenda.filter(
    (item) =>
      item.status !== "Done" &&
      itemTime(item) >= now,
  );

  const ongoing = outputs.items?.filter(
    (item) => item.status === "Ongoing",
  ).length;

  const overdue = outputs.items?.filter(
    (item) =>
      item.status !== "Done" &&
      itemTime(item) < now,
  ).length;

  return (
    <>
      {/* Wallet and net worth */}

      <Card
        view="Expenses"
        title="Wallet & Net Worth"
      >
        <div>
          <p className="metric-label">
            Overall net worth
          </p>

          <p className="mt-1 break-all text-4xl font-semibold tracking-tight text-emerald-100 tabular-nums">
            {finance.netWorth === null
              ? "—"
              : hidden ? "••••" : php(finance.netWorth)}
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
                  ? hidden ? "••••" : php(finance.balances[id])
                  : "—"}
              </dd>
            </div>
          ))}
        </dl>

        {finance.balanceError ? (
          <p role="alert">
            {finance.balanceError}
          </p>
        ) : (
          finance.cached &&
          finance.balances && (
            <p className="text-xs">
              Showing cached balances.
            </p>
          )
        )}
      </Card>

      {/* Calendar and reminders */}

      <Card
        view="Calendar"
        title="Calendar & Reminders"
      >
        <Summary
          items={upcoming}
          loading={
            !activities.items ||
            !outputs.items
          }
          error={
            activities.error ||
            outputs.error
          }
        />
      </Card>

      {/* Today's schedule */}

      <Card
        view="Schedule"
        title="Today's Schedule"
      >
        <p className="metric-label">
          {weekdays[day]}
        </p>

        {week.error ? (
          <p role="alert">
            {week.error}
          </p>
        ) : !classes ? (
          <p>Loading classes…</p>
        ) : !classes.length ? (
          <p>
            {day === 6
              ? "Free / Study Day"
              : "No classes today."}
          </p>
        ) : (
          <ul className="divide-y divide-emerald-300/15">
            {classes.map((slot) => (
              <li
                key={slot.id}
                className="flex flex-wrap justify-between gap-2 py-3"
              >
                <strong>
                  {slot.subject}
                </strong>

                <span className="text-sm tabular-nums text-emerald-100/80">
                  {clockLabel(slot.start)}
                  {" – "}
                  {clockLabel(slot.end)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {/* Outputs and deadlines */}

      <Card
        view="Outputs"
        title="Outputs & Deadlines"
      >
        <dl className="grid grid-cols-2 gap-3">
          <div>
            <dt className="metric-label">
              Ongoing
            </dt>

            <dd className="text-2xl font-semibold">
              {ongoing ?? "—"}
            </dd>
          </div>

          <div>
            <dt className="metric-label">
              Overdue
            </dt>

            <dd
              className={
                "text-2xl font-semibold " +
                (
                  overdue
                    ? "text-amber-200"
                    : ""
                )
              }
            >
              {overdue ?? "—"}
            </dd>
          </div>
        </dl>

        <p className="metric-label">
          Upcoming deadlines
        </p>

        <Summary
          items={upcoming.filter(
            (item) =>
              item.kind === "output",
          )}
          loading={!outputs.items}
          error={outputs.error}
        />
      </Card>
    </>
  );
}