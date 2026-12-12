"use client";

import { useRef, useState, type FormEvent } from "react";
import { SectionIcon } from "@/components/FloatingNav";
import WalletGrid from "@/components/WalletGrid";
import {
  financeError,
  kindLabels,
  localDate,
  php,
  saveFinanceEntry,
  useFinance,
  walletIds,
  walletNames,
  type FinanceEntry,
  type WalletId,
} from "@/hooks/useFinance";

const control =
  "mt-1 block min-h-11 w-full min-w-0 rounded-xl border border-emerald-400/25 " +
  "bg-[#04120d] px-3 py-2 text-sm text-emerald-50 focus:border-emerald-300";

const submitButton =
  "min-h-11 self-end rounded-xl bg-[#89f7be] px-4 py-2 text-sm font-semibold " +
  "text-[#072519] hover:bg-emerald-200 disabled:opacity-50";

function EntryForm({ compact, ready }: { compact: boolean; ready: boolean }) {
  const [kind, setKind] = useState<"expense" | "income">("expense");
  const [wallet, setWallet] = useState<WalletId>("cash");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const lock = useRef(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current || !ready) return;

    const form = event.currentTarget;
    const fields = new FormData(form);
    lock.current = true;
    setBusy(true);
    setError("");
    setSuccess("");

    try {
      await saveFinanceEntry({
        kind: compact ? "expense" : kind,
        wallet,
        amount: String(fields.get("amount") ?? ""),
        category: String(fields.get("category") ?? "General"),
        note: String(fields.get("note") ?? ""),
        date: compact ? localDate() : String(fields.get("date") ?? ""),
      });

      const amount = form.elements.namedItem("amount");
      if (amount instanceof HTMLInputElement) amount.value = "";
      const note = form.elements.namedItem("note");
      if (note instanceof HTMLInputElement) note.value = "";
      setSuccess(compact || kind === "expense" ? "Expense recorded." : "Income recorded.");
    } catch (cause) {
      setError(financeError(cause));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} aria-label={compact ? "Quick expense" : "New transaction"}>
      <fieldset disabled={busy || !ready}
        className={`grid min-w-0 gap-3 ${compact ? "sm:grid-cols-3" : "sm:grid-cols-2 lg:grid-cols-3"}`}>
        {!compact && (
          <label className="text-sm">Type
            <select value={kind} className={control} onChange={(event) => {
              const next = event.target.value as "expense" | "income";
              setKind(next);
              if (next === "income" && wallet === "spaylaterPayable") setWallet("cash");
            }}>
              <option value="expense">Expense</option>
              <option value="income">Income</option>
            </select>
          </label>
        )}

        <label className="text-sm">Amount (₱)
          <input name="amount" type="number" min="0.01" step="0.01" inputMode="decimal"
            required placeholder="0.00" className={control} />
        </label>
        <label className="text-sm">Wallet
          <select value={wallet} className={control}
            onChange={(event) => setWallet(event.target.value as WalletId)}>
            {walletIds.filter((id) => kind !== "income" || id !== "spaylaterPayable").map((id) => (
              <option key={id} value={id}>{walletNames[id]}</option>
            ))}
          </select>
        </label>

        {!compact && (
          <>
            <label className="text-sm">Category
              <input name="category" list="finance-categories" defaultValue="General"
                required maxLength={50} className={control} />
              <datalist id="finance-categories">
                {["General", "Food", "Transport", "Bills", "Shopping", "Health", "Salary", "Freelance"]
                  .map((value) => <option key={value} value={value} />)}
              </datalist>
            </label>
            <label className="text-sm">Date
              <input name="date" type="date" required defaultValue={localDate()} className={control} />
            </label>
            <label className="text-sm">Note (optional)
              <input name="note" maxLength={240} className={control} />
            </label>
          </>
        )}

        <button type="submit" className={submitButton}>
          {busy ? "Saving…" : compact ? "Add expense" : "Save transaction"}
        </button>
      </fieldset>

      {error && <p role="alert" className="mt-2 text-sm text-amber-200">{error}</p>}
      {success && <p role="status" className="mt-2 text-sm text-emerald-200">{success}</p>}
    </form>
  );
}

function Feed({ entries }: { entries: FinanceEntry[] | null }) {
  if (!entries) return <p className="text-sm text-emerald-100/70">Waiting for transaction history…</p>;
  if (!entries.length) return <p className="text-sm text-emerald-100/70">Your first transaction will appear here.</p>;

  return (
    <ul className="divide-y divide-emerald-300/10">
      {entries.map((entry) => (
        <li key={entry.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 py-3">
          <div>
            <p className="break-words font-medium">{entry.category}</p>
            <p className="mt-1 text-xs text-emerald-100/70">
              <time dateTime={entry.date}>{entry.date}</time>
              {" · "}{walletNames[entry.wallet]}
              {entry.kind === "settlement" && " → SPayLater"}
            </p>
            {entry.note && <p className="mt-1 break-words text-sm text-emerald-100/80">{entry.note}</p>}
          </div>
          <div className="text-right">
            <p className="font-semibold tabular-nums">{php(entry.cents)}</p>
            <p className="text-xs text-emerald-100/70">{kindLabels[entry.kind]}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

export default function ExpensesSection({ compact = false }: { compact?: boolean }) {
  const finance = useFinance(!compact);
  const { balances, netWorth } = finance;

  return (
    <article className={`glass-card pointer-events-auto ${compact ? "col-span-7" : "col-span-full"}`}>
      <div className="card-head">
        <span className="card-icon"><SectionIcon view="Expenses" size={21} /></span>
        <h2 className="text-lg font-semibold tracking-tight">Expenses &amp; Net Worth</h2>
        {compact && <a href="#expenses" className="card-open" aria-label="Open expenses">↗</a>}
      </div>

      <div>
        <p className="metric-label">Overall net worth</p>
        <p className="mt-1 break-all text-4xl font-semibold tracking-tight text-emerald-100 tabular-nums">
          {netWorth === null ? "—" : php(netWorth)}
        </p>
        {finance.cached && (
          <p className="mt-1 text-xs text-emerald-100/70">
            {balances ? "Showing cached balances." : "Waiting for wallet balances."}
          </p>
        )}
      </div>

      {finance.balanceError && <p role="alert" className="text-amber-200">{finance.balanceError}</p>}

      {compact ? (
        <dl className="grid grid-cols-2 gap-3">
          {walletIds.map((id) => (
            <div key={id} className="min-w-0 border-l border-emerald-300/30 pl-3">
              <dt className="text-xs text-emerald-100/70">
                {id === "spaylaterPayable" ? "SPayLater payable" : walletNames[id]}
              </dt>
              <dd className="break-all font-medium tabular-nums">{balances ? php(balances[id]) : "—"}</dd>
            </div>
          ))}
        </dl>
      ) : <WalletGrid balances={balances} />}

      <section className="border-t border-emerald-300/15 pt-4">
        <h3 className="mb-3 font-semibold">{compact ? "Quick expense" : "New transaction"}</h3>
        <EntryForm compact={compact} ready={balances !== null} />
      </section>

      {!compact && (
        <section className="border-t border-emerald-300/15 pt-4">
          <h3 className="mb-2 font-semibold">Recent transactions</h3>
          {finance.feedError
            ? <p role="alert" className="text-amber-200">{finance.feedError}</p>
            : <Feed entries={finance.recent} />}
        </section>
      )}
    </article>
  );
}