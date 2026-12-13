"use client";

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";

import WalletGrid from "@/components/WalletGrid";

import {
  deleteFinanceEntry,
  financeError,
  kindLabels,
  localDate,
  php,
  saveFinanceEntry,
  useFinance,
  walletIds,
  walletNames,
  type EntryKind,
  type FinanceEntry,
  type WalletId,
} from "@/hooks/useFinance";

const field =
  "mt-1 block w-full min-w-0 min-h-11 rounded-xl " +
  "border border-emerald-400/25 bg-[#04120d] px-3 py-2";

const button =
  "min-h-11 rounded-xl px-4 py-2 text-sm " +
  "font-semibold disabled:opacity-50";

type Action = {
  entry: FinanceEntry;
  mode: "edit" | "delete";
};

function EntryForm({
  action,
  ready,
  close,
}: {
  action?: Action;
  ready: boolean;
  close?: () => void;
}) {
  const original = action?.entry;

  const removing =
    action?.mode === "delete";

  const [kind, setKind] =
    useState<EntryKind>(
      original?.kind ?? "expense",
    );

  const [wallet, setWallet] =
    useState<WalletId>(
      original?.wallet ?? "cash",
    );

  const [busy, setBusy] =
    useState(false);

  const [error, setError] =
    useState("");

  const [message, setMessage] =
    useState("");

  const locked = useRef(false);

  const dialog =
    useRef<HTMLDialogElement>(null);

  const title = removing
    ? "Delete transaction?"
    : original
      ? "Edit transaction"
      : "New transaction";

  useEffect(() => {
    const node = dialog.current;

    node?.showModal();

    return () => node?.close();
  }, []);

  async function submit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    if (!ready || locked.current) {
      return;
    }

    const form = event.currentTarget;

    const data = new FormData(form);

    const value = (key: string) =>
      String(data.get(key) ?? "");

    locked.current = true;

    setBusy(true);
    setError("");
    setMessage("");

    try {
      if (removing && original) {
        await deleteFinanceEntry(
          original,
        );
      } else {
        await saveFinanceEntry(
          {
            kind,
            wallet,
            amount: value("amount"),
            category: value("category"),
            date: value("date"),
            note: value("note"),
          },
          original,
        );
      }

      if (close) {
        close();
      } else {
        for (const key of [
          "amount",
          "note",
        ]) {
          const input =
            form.elements.namedItem(key);

          if (
            input instanceof HTMLInputElement
          ) {
            input.value = "";
          }
        }

        setMessage(
          kindLabels[kind] + " recorded.",
        );
      }
    } catch (e) {
      setError(financeError(e));
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  const form = (
    <form
      aria-label={title}
      onSubmit={submit}
    >
      <h3 className="mb-3 font-semibold">
        {title}
      </h3>

      {original && (
        <p className="mb-4 text-sm text-emerald-100/80">
          {original.category}
          {" · "}
          {php(original.cents)}
          {" · "}
          {walletNames[original.wallet]}
          {" · "}
          {original.date}

          {removing &&
            " This reverses its effect on your tracked balances. This cannot be undone."}
        </p>
      )}

      <fieldset
        disabled={busy || !ready}
        className={
          original
            ? "grid min-w-0 gap-3"
            : "grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-3"
        }
      >
        {!removing && (
          <>
            <label>
              Type

              <select
                className={field}
                value={kind}
                disabled={
                  kind !== "expense" &&
                  kind !== "income"
                }
                onChange={(event) => {
                  const next =
                    event.target.value as EntryKind;

                  setKind(next);

                  if (
                    next === "income" &&
                    wallet === "spaylaterPayable"
                  ) {
                    setWallet("cash");
                  }
                }}
              >
                <option value="expense">
                  Expense
                </option>

                <option value="income">
                  Income
                </option>

                {kind !== "expense" &&
                  kind !== "income" && (
                    <option value={kind}>
                      {kindLabels[kind]}
                    </option>
                  )}
              </select>
            </label>

            <label>
              Amount (₱)

              <input
                className={field}
                name="amount"
                type="number"
                required
                min="0.01"
                step="0.01"
                inputMode="decimal"
                placeholder="0.00"
                defaultValue={
                  original
                    ? (
                        original.cents / 100
                      ).toFixed(2)
                    : ""
                }
              />
            </label>

            <label>
              {kind === "settlement"
                ? "Pay from"
                : "Wallet"}

              <select
                className={field}
                value={wallet}
                onChange={(event) =>
                  setWallet(
                    event.target.value as WalletId,
                  )
                }
              >
                {walletIds
                  .filter(
                    (id) =>
                      id !== "spaylaterPayable" ||
                      (
                        kind !== "income" &&
                        kind !== "settlement"
                      ),
                  )
                  .map((id) => (
                    <option
                      key={id}
                      value={id}
                    >
                      {walletNames[id]}
                    </option>
                  ))}
              </select>
            </label>

            <label>
              Category

              <input
                className={field}
                name="category"
                list="finance-categories"
                required
                maxLength={50}
                defaultValue={
                  original?.category ??
                  "General"
                }
              />
            </label>

            <label>
              Date

              <input
                className={field}
                name="date"
                type="date"
                required
                defaultValue={
                  original?.date ??
                  localDate()
                }
              />
            </label>

            <label>
              Note (optional)

              <input
                className={field}
                name="note"
                maxLength={240}
                defaultValue={
                  original?.note ?? ""
                }
              />
            </label>
          </>
        )}

        <button
          type="submit"
          className={
            button +
            (
              removing
                ? " bg-rose-300 text-rose-950"
                : " bg-emerald-200 text-emerald-950"
            )
          }
        >
          {busy
            ? "Saving…"
            : removing
              ? "Confirm delete"
              : original
                ? "Save changes"
                : "Save transaction"}
        </button>
      </fieldset>

      {error && (
        <p
          role="alert"
          className="mt-2 text-amber-200"
        >
          {error}
        </p>
      )}

      {message && (
        <p
          role="status"
          className="mt-2 text-emerald-200"
        >
          {message}
        </p>
      )}

      {close && (
        <button
          type="button"
          disabled={busy}
          onClick={close}
          className={
            button +
            " mt-2 w-full border border-emerald-300/25"
          }
        >
          Cancel
        </button>
      )}
    </form>
  );

  if (!original) {
    return form;
  }

  return (
    <dialog
      ref={dialog}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();

        if (!locked.current) {
          close?.();
        }
      }}
      className="fixed inset-0 m-auto max-h-[90dvh] w-[min(92vw,28rem)] overflow-y-auto rounded-2xl border border-emerald-400/30 bg-[#091914] p-5 text-emerald-50 backdrop:bg-black/70"
    >
      {form}
    </dialog>
  );
}

export default function ExpensesSection() {
  const finance = useFinance(true);

  const [action, setAction] =
    useState<Action | null>(null);

  return (
    <article className="glass-card pointer-events-auto col-span-full">
      {/* Overall net worth */}

      <div>
        <p className="metric-label">
          Overall net worth
        </p>

        <p className="mt-1 break-all text-4xl font-semibold tracking-tight text-emerald-100 tabular-nums">
          {finance.netWorth === null
            ? "—"
            : php(finance.netWorth)}
        </p>

        {finance.cached && (
          <p className="text-xs">
            Cached data. Changes require a
            connection.
          </p>
        )}

        {finance.balanceError && (
          <p role="alert">
            {finance.balanceError}
          </p>
        )}
      </div>

      {/* Four wallet cards */}

      <WalletGrid
        balances={finance.balances}
      />

      {/* New transaction */}

      <section className="border-t border-emerald-300/15 pt-4">
        <datalist id="finance-categories">
          {[
            "General",
            "Food",
            "Transport",
            "Bills",
            "Shopping",
            "Health",
            "Salary",
            "Freelance",
          ].map((name) => (
            <option
              key={name}
              value={name}
            />
          ))}
        </datalist>

        <EntryForm
          ready={!!finance.balances}
        />
      </section>

      {/* Transaction history */}

      <section className="border-t border-emerald-300/15 pt-4">
        <h3 className="font-semibold">
          Recent transactions
        </h3>

        {finance.feedError ? (
          <p role="alert">
            {finance.feedError}
          </p>
        ) : !finance.recent ? (
          <p>Waiting for transactions…</p>
        ) : (
          !finance.recent.length && (
            <p>No transactions yet.</p>
          )
        )}

        <ul className="divide-y divide-emerald-300/15">
          {finance.recent?.map((entry) => (
            <li
              key={entry.id}
              className="py-3"
            >
              <div className="flex flex-wrap justify-between gap-2 font-semibold">
                <span>
                  {entry.category}
                </span>

                <span className="tabular-nums">
                  {php(entry.cents)}
                </span>
              </div>

              <p className="text-sm text-emerald-100/70">
                {entry.date}
                {" · "}
                {walletNames[entry.wallet]}
                {" · "}
                {kindLabels[entry.kind]}
              </p>

              {entry.note && (
                <p className="mt-1 break-words text-sm">
                  {entry.note}
                </p>
              )}

              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  className={
                    button +
                    " bg-emerald-300/10 text-emerald-200"
                  }
                  onClick={() =>
                    setAction({
                      entry,
                      mode: "edit",
                    })
                  }
                >
                  Edit
                </button>

                <button
                  type="button"
                  className={
                    button +
                    " bg-rose-300/10 text-rose-200"
                  }
                  onClick={() =>
                    setAction({
                      entry,
                      mode: "delete",
                    })
                  }
                >
                  Delete
                </button>
              </div>
            </li>
          ))}
        </ul>
      </section>

      {/* Edit and delete dialogs */}

      {action && (
        <EntryForm
          action={action}
          ready={!!finance.balances}
          close={() => setAction(null)}
        />
      )}
    </article>
  );
}