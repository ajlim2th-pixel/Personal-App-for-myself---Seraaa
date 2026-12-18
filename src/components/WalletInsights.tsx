"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  doc,
  setDoc,
  deleteDoc,
  query,
  where,
  onSnapshot,
  updateDoc,
} from "firebase/firestore";
import { ownerCollection } from "@/lib/firebase";
import { useRecords } from "@/hooks/useRecords";
import { readFinanceEntry, php, financeError } from "@/hooks/useFinance";
import {
  advance,
  budget,
  monthShift,
  monthlyTotals,
  type Plan,
  type Bill,
  type Goal,
} from "@/lib/budget";

const monthLabel = new Intl.DateTimeFormat("en-PH", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const money = {
  type: "number",
  min: "0.01",
  max: "999999999",
  step: "0.01",
  inputMode: "decimal",
  required: true,
} as const;

export default function WalletInsights({
  today,
  net,
  tab,
}: {
  today: string;
  net: number | null;
  tab: "Insights" | "Plan";
}) {
  const { rows, error, sync } = useRecords<Plan>("walletPlan");
  const [issue, setIssue] = useState("");
  const [editing, edit] = useState("");
  const [kind, choose] = useState<"goal" | "bill">("goal");
  if (error) return <p role="alert">{error}</p>;
  if (!rows) return <p role="status">Loading plan…</p>;
  const dates = rows.dates?.kind === "dates" ? rows.dates : null;
  const totals = net === null ? null : budget(Object.values(rows), today, net);
  const before = rows[editing];
  const item = before?.kind === "dates" ? undefined : before;
  const mode = item?.kind ?? kind;
  function commit(task: Promise<void>) {
    setIssue("");
    task.catch((e) => setIssue(financeError(e)));
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const name = String(data.get("name")).trim();
    const amount = Math.round(Number(data.get("amount")) * 100);
    const saved = Math.round(Number(data.get("saved")) * 100);
    const next = String(data.get("next"));
    if (!name || saved > amount) {
      setIssue(!name ? "Enter a name." : "Saved amount exceeds the goal.");
      return;
    }
    const plan: Goal | Bill =
      mode === "goal"
        ? { kind: mode, name, amount, saved }
        : {
            kind: mode,
            name,
            amount,
            next,
            anchor:
              item?.kind === "bill" && item.next === next
                ? item.anchor
                : Number(next.slice(-2)),
          };
    const collection = ownerCollection("walletPlan");
    commit(setDoc(item ? doc(collection, editing) : doc(collection), plan));
    e.currentTarget.reset();
    edit("");
  }
  return (
    <div className="phase-panel grid gap-4">
      <div className="well">
        <div className="flex flex-wrap justify-between gap-2">
          <p className="metric-label">Daily spending estimate</p>
          <span className="muted">{sync}</span>
        </div>
        {totals?.daily != null ? (
          <div className="mt-2 grid items-center gap-3 sm:grid-cols-2">
            <div>
              <strong className="text-3xl text-emerald-200">
                {php(totals.daily)}
              </strong>
              <p className="muted">
                {totals.days} days until {dates?.allowance} · including today
              </p>
            </div>
            <div className="space-y-1">
              {[
                ["Net worth", net!],
                ["Savings reserved", totals.saved],
                ["Bills reserved", totals.bills],
                ["Available", totals.available],
              ].map(([title, value]) => (
                <div
                  key={title}
                  className="flex flex-wrap justify-between gap-1"
                >
                  <span>{title}</span>
                  <span className="tabular-nums">{php(Number(value))}</span>
                </div>
              ))}
            </div>
            {totals.available < 0 && (
              <p className="text-amber-200">
                Your reservations exceed your net worth by{" "}
                {php(-totals.available)}.
              </p>
            )}
          </div>
        ) : (
          <p className="mt-2">
            {net === null
              ? "Waiting for balances…"
              : "Set your next allowance date in Plan to see a daily estimate."}
          </p>
        )}
      </div>
      {tab === "Insights" ? (
        <Monthly key={today.slice(0, 7)} today={today} />
      ) : (
        <>
          {issue && (
            <p role="alert" className="text-amber-200">
              {issue}
            </p>
          )}
          <div className="grid items-start gap-4 md:grid-cols-2">
            <div className="grid gap-4">
              <form
                className="well grid gap-3"
                key={JSON.stringify(dates)}
                onSubmit={(e) => {
                  e.preventDefault();
                  const data = new FormData(e.currentTarget);
                  commit(
                    setDoc(doc(ownerCollection("walletPlan"), "dates"), {
                      kind: "dates",
                      allowance: String(data.get("allowance")),
                      spay: String(data.get("spay")),
                    }),
                  );
                }}
              >
                <h2 className="text-lg font-semibold">Budget dates</h2>
                <label>
                  Next allowance
                  <input
                    type="date"
                    name="allowance"
                    max="2100-12-31"
                    defaultValue={dates?.allowance}
                  />
                </label>
                <label>
                  SPayLater due date
                  <input
                    type="date"
                    name="spay"
                    max="2100-12-31"
                    defaultValue={dates?.spay}
                  />
                </label>
                <p className="muted">
                  The bell reminds you 48 hours before 11:59 PM Manila time.
                  Clear the date after paying. Net worth already deducts
                  SPayLater.
                </p>
                {dates?.spay && dates.spay <= today && (
                  <p className="text-amber-200">
                    SPayLater{" "}
                    {dates.spay === today ? "due today" : "due date passed"} ·
                    Check your payment.
                  </p>
                )}
                <button className="save">Save dates</button>
              </form>
              <form
                id="plan-editor"
                key={editing + mode}
                className="well grid gap-3"
                onSubmit={submit}
              >
                <h2 className="text-lg font-semibold">
                  {item ? "Edit" : "Add"}{" "}
                  {mode === "bill" ? "monthly bill" : "savings goal"}
                </h2>
                {!item && (
                  <label>
                    Type
                    <select
                      value={mode}
                      onChange={(e) =>
                        choose(e.target.value === "bill" ? "bill" : "goal")
                      }
                    >
                      <option value="goal">Savings goal</option>
                      <option value="bill">Monthly bill</option>
                    </select>
                  </label>
                )}
                <label>
                  Name
                  <input
                    required
                    maxLength={65}
                    name="name"
                    defaultValue={item?.name}
                    placeholder={
                      mode === "bill" ? "Music subscription" : "New laptop"
                    }
                  />
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <label>
                    {mode === "goal" ? "Target" : "Amount"} (₱)
                    <input
                      {...money}
                      name="amount"
                      defaultValue={item && item.amount / 100}
                    />
                  </label>
                  {mode === "goal" ? (
                    <label>
                      Saved (₱)
                      <input
                        {...money}
                        min="0"
                        name="saved"
                        defaultValue={
                          item?.kind === "goal" ? item.saved / 100 : 0
                        }
                      />
                    </label>
                  ) : (
                    <label>
                      Next due
                      <input
                        required
                        type="date"
                        name="next"
                        min="2000-01-01"
                        max="2100-12-31"
                        defaultValue={item?.kind === "bill" ? item.next : today}
                      />
                    </label>
                  )}
                </div>
                <button className="save">
                  {item
                    ? "Save changes"
                    : mode === "goal"
                      ? "Add goal"
                      : "Add bill"}
                </button>
                {item && (
                  <button type="button" onClick={() => edit("")}>
                    Cancel edit
                  </button>
                )}
              </form>
            </div>
            <div className="grid gap-5">
              {(["goal", "bill"] as const).map((group) => {
                const entries = Object.entries(rows).filter(
                  ([, p]) => p.kind === group,
                );
                return (
                  <section key={group} className="grid gap-2">
                    <h2 className="text-lg font-semibold">
                      {group === "goal" ? "Savings goals" : "Monthly bills"}
                    </h2>
                    <p className="muted">
                      {group === "goal"
                        ? "Reserve money already in your wallets. This does not move funds."
                        : "Unpaid bills before your next allowance are reserved. Advance the date after logging payment in Accounts."}
                    </p>
                    {!entries.length && (
                      <p className="well">
                        No {group === "goal" ? "goals" : "bills"} yet.
                      </p>
                    )}
                    {entries.map(([id, p]) => {
                      if (p.kind === "dates") return null;
                      const ref = doc(ownerCollection("walletPlan"), id);
                      return (
                        <div className="well" key={id}>
                          <div className="flex flex-wrap justify-between gap-2">
                            <strong>{p.name}</strong>
                            <b className="text-emerald-200">
                              {p.kind === "goal" ? php(p.saved) + " / " : ""}
                              {php(p.amount)}
                            </b>
                          </div>
                          {p.kind === "goal" ? (
                            <>
                              <progress
                                aria-label={p.name}
                                className="mt-2 h-2 w-full accent-emerald-300"
                                value={p.saved}
                                max={p.amount}
                              />
                              <p className="muted">
                                {Math.floor((100 * p.saved) / p.amount)}% saved
                              </p>
                            </>
                          ) : (
                            <p
                              className={
                                p.next <= today ? "text-amber-200" : "muted"
                              }
                            >
                              Due {p.next} · monthly
                            </p>
                          )}
                          <div className="flex flex-wrap gap-x-4 text-emerald-200">
                            {p.kind === "bill" && (
                              <button
                                onClick={() => {
                                  const next = advance(p.next, p.anchor);
                                  if (
                                    confirm(
                                      "Move the next due date to " +
                                        next +
                                        "? This won't record a transaction.",
                                    )
                                  )
                                    commit(updateDoc(ref, { next }));
                                }}
                              >
                                Advance a month
                              </button>
                            )}
                            <button
                              onClick={() => {
                                edit(id);
                                requestAnimationFrame(() =>
                                  document
                                    .getElementById("plan-editor")
                                    ?.scrollIntoView({ block: "center" }),
                                );
                              }}
                            >
                              Edit
                            </button>
                            <button
                              className="text-rose-200"
                              onClick={() => {
                                if (
                                  confirm(
                                    "Remove " + p.name + " from your plan?",
                                  )
                                ) {
                                  commit(deleteDoc(ref));
                                  if (editing === id) edit("");
                                }
                              }}
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </section>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function Monthly({ today }: { today: string }) {
  const [month, change] = useState(today.slice(0, 7));
  const [selected, pick] = useState(today);
  const [data, set] = useState<{
    month: string;
    cached: boolean;
    stats: ReturnType<typeof monthlyTotals>;
  }>();
  const [error, fail] = useState("");
  useEffect(() => {
    const q = query(
      ownerCollection("expenses"),
      where("date", ">=", month + "-01"),
      where("date", "<", monthShift(month, 1) + "-01"),
    );
    return onSnapshot(
      q,
      { includeMetadataChanges: true },
      (snap) => {
        try {
          const stats = monthlyTotals(
            snap.docs.map((d) => readFinanceEntry(d.id, d.data())),
          );
          set({ month, cached: snap.metadata.fromCache, stats });
          fail("");
        } catch (e) {
          fail(financeError(e));
        }
      },
      (e) => fail(financeError(e)),
    );
  }, [month]);
  const first = new Date(month + "-01");
  const n = new Date(
    Date.parse(monthShift(month, 1) + "-01") - 86400000,
  ).getUTCDate();
  const stats = data?.month === month ? data.stats : null;
  const peak = stats ? Math.max(1, ...stats.daily.values()) : 1;
  function move(offset: number) {
    const m = monthShift(month, offset);
    change(m);
    pick(m === today.slice(0, 7) ? today : m + "-01");
    fail("");
  }
  return (
    <section className="grid gap-4">
      <div className="flex items-center justify-between">
        <button
          aria-label="Previous month"
          className="w-11 rounded-full border border-emerald-300/20"
          onClick={() => move(-1)}
        >
          ‹
        </button>
        <h2 className="text-lg font-bold">{monthLabel.format(first)}</h2>
        <button
          aria-label="Next month"
          className="w-11 rounded-full border border-emerald-300/20"
          disabled={month >= today.slice(0, 7)}
          onClick={() => move(1)}
        >
          ›
        </button>
      </div>
      {error ? (
        <p role="alert">{error}</p>
      ) : !stats ? (
        <p>Loading month…</p>
      ) : (
        <>
          {data?.cached && (
            <p className="muted">Cached month · totals may be incomplete</p>
          )}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {(
              [
                ["Income", stats.income],
                ["Spent", stats.spent],
                ["Net flow", stats.income - stats.spent],
              ] as const
            ).map(([title, amount]) => (
              <div
                key={title}
                data-flow={title}
                className="well last:col-span-2 sm:last:col-span-1"
              >
                <p className="metric-label">{title}</p>
                <b className="text-lg text-emerald-100 sm:text-2xl">
                  {php(amount)}
                </b>
              </div>
            ))}
          </div>
          <div className="grid items-start gap-4 md:grid-cols-2">
            <div className="well grid gap-3">
              <h3 className="font-semibold">Spending by category</h3>
              {!stats.spent && <p>No expenses this month.</p>}
              {stats.categories.map(([key, cents]) => (
                <div key={key}>
                  <div className="flex flex-wrap justify-between gap-1">
                    <span className="capitalize">
                      {key} · {Math.round((cents * 100) / stats.spent)}%
                    </span>
                    <b>{php(cents)}</b>
                  </div>
                  <div className="mt-1 h-1.5 rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full bg-emerald-300"
                      style={{ width: (cents * 100) / stats.spent + "%" }}
                    />
                  </div>
                </div>
              ))}
              <p className="muted">
                Balance adjustments and SPayLater repayments are excluded.
              </p>
            </div>
            <div className="well">
              <h3 className="font-semibold">Daily spending</h3>
              <p className="muted">Brighter days mean more spending.</p>
              <div className="my-3 grid grid-cols-7 gap-1 text-center text-xs">
                {"Su Mo Tu We Th Fr Sa".split(" ").map((day) => (
                  <span key={day}>{day}</span>
                ))}
                {Array.from({ length: n }, (_, i) => {
                  const date = month + "-" + String(i + 1).padStart(2, "0");
                  const amount = stats.daily.get(date) ?? 0;
                  return (
                    <button
                      key={date}
                      aria-label={date + " " + php(amount)}
                      aria-pressed={date === selected}
                      className="heat-day rounded-lg aria-pressed:ring-2 aria-pressed:ring-emerald-100"
                      style={{
                        gridColumnStart:
                          i === 0 ? first.getUTCDay() + 1 : undefined,
                        background: amount
                          ? "rgba(var(--heat-rgb, 52,211,153)," +
                            (0.18 + (0.62 * amount) / peak) +
                            ")"
                          : "#ffffff09",
                        color: amount / peak > 0.65 ? "#02170f" : "white",
                      }}
                      onClick={() => pick(date)}
                    >
                      {i + 1}
                    </button>
                  );
                })}
              </div>
              <p aria-live="polite">
                {selected} · <b>{php(stats.daily.get(selected) ?? 0)}</b>
              </p>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
