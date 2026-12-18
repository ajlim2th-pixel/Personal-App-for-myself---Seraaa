"use client";

import { useState } from "react";

import { itemTime, type Planner } from "@/hooks/usePlanner";

import {
  button,
  ItemCard,
  ItemForm,
  PlannerPanel,
} from "@/components/PlannerItems";

export default function OutputsSection({
  planner,
  compact = false,
}: {
  planner: Planner;
  compact?: boolean;
}) {
  const [filter, setFilter] = useState("All");

  const [available, budget] = useState("");
  const [adding, setAdding] = useState(false);

  const { items, error } = planner.outputs;

  const visible = compact
    ? items
        ?.filter(
          (item) => item.status !== "Done" && itemTime(item) >= planner.now,
        )
        .slice(0, 3)
    : items?.filter(
        (item) =>
          (filter === "All" || item.status === filter) &&
          (!available ||
            !item.submission?.minutes ||
            Number(item.submission.minutes) <= Number(available)),
      );

  return (
    <PlannerPanel
      view="Outputs"
      title="Outputs & Deadlines"
      compact={compact}
      width="col-span-7"
    >
      {compact ? (
        <h3>Upcoming deadlines</h3>
      ) : (
        <>
          <label className="student-card">
            Available study minutes
            <input
              type="number"
              min={1}
              placeholder="Any duration"
              value={available}
              onChange={(e) => budget(e.target.value)}
            />
          </label>
          <button
            type="button"
            className="output-toggle"
            aria-expanded={adding}
            aria-controls="new-output"
            onClick={() => setAdding(!adding)}
          >
            {adding ? "Hide form" : "+ Add output"}
          </button>

          <div id="new-output">
            <ItemForm
              kind="output"
              date={planner.today}
              onClose={adding ? () => setAdding(false) : undefined}
            />
          </div>

          <div
            role="group"
            aria-label="Filter outputs"
            className="flex flex-wrap gap-2"
          >
            {["All", "Ongoing", "Done", ""].map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={filter === value}
                onClick={() => setFilter(value)}
                className={
                  button +
                  " aria-pressed:bg-emerald-200 aria-pressed:text-emerald-950"
                }
              >
                {value || "No status"}
              </button>
            ))}
          </div>
        </>
      )}

      {error && (
        <p role="alert" className="text-amber-200">
          {error}
        </p>
      )}

      {!error && !visible && <p role="status">Loading outputs…</p>}

      {visible?.length === 0 && (
        <p>{compact ? "No upcoming deadlines." : "No outputs in this view."}</p>
      )}

      <div className="grid gap-2">
        {visible?.map((item) => (
          <ItemCard key={item.id} item={item} />
        ))}
      </div>
    </PlannerPanel>
  );
}
