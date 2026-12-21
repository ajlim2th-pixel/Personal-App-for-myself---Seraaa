"use client";

import { Banknote, WalletCards } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRecords } from "@/hooks/useRecords";
import { ownerCollection } from "@/lib/firebase";
import { doc, setDoc } from "firebase/firestore";
import type { Preferences } from "./Library";
import { walletArt } from "@/generated/wallet-art";
import {
  financeError,
  localDate,
  php,
  saveFinanceEntry,
  walletIds,
  walletNames,
  type AssetWallet,
  type Balances,
  type WalletId,
} from "@/hooks/useFinance";

type Action = {
  kind: "increase" | "decrease" | "settlement";
  wallet: WalletId;
};

const cardColors: Record<WalletId, string> = {
  gotyme: "linear-gradient(125deg,#0a2133 10%,#0b4259 68%,#1384ac 150%)",
  gcash: "linear-gradient(120deg,#12377e 0%,#095ac7 65%,#0878d7 110%)",
  cash: "linear-gradient(120deg,#093d34 0%,#0c705d 72%,#20b58e 150%)",
  spaylaterPayable:
    "linear-gradient(120deg,#802f27 0%,#b7422a 65%,#df613f 115%)",
};

const smallButton =
  "min-h-10 rounded-xl border border-white/45 bg-black/15 px-3 font-semibold " +
  "hover:bg-black/30 disabled:opacity-45";

function WalletBrand({ wallet }: { wallet: WalletId }) {
  if (wallet === "cash" || wallet === "spaylaterPayable") {
    const Icon = wallet === "cash" ? Banknote : WalletCards;
    return (
      <div className="wallet-brand">
        <Icon size={31} strokeWidth={1.75} aria-hidden />
        {wallet === "cash" ? "Cash" : "SPayLater"}
      </div>
    );
  }

  return (
    <img
      src={walletArt[wallet]}
      alt={walletNames[wallet]}
      className="h-9 max-w-40 object-contain brightness-0 invert"
    />
  );
}

function AdjustmentDialog({
  action,
  balances,
  onClose,
}: {
  action: Action;
  balances: Balances;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const locked = useRef(false);
  const [funding, setFunding] = useState<AssetWallet>("gotyme");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const settle = action.kind === "settlement";
  const title = settle
    ? "Pay / Settle SPayLater"
    : `${action.kind === "increase" ? "Increase" : "Decrease"} ${walletNames[action.wallet]}`;

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked.current) return;
    const fields = new FormData(event.currentTarget);
    locked.current = true;
    setBusy(true);
    setError("");

    try {
      await saveFinanceEntry({
        kind: action.kind,
        wallet: settle ? funding : action.wallet,
        amount: String(fields.get("amount") ?? ""),
        category: settle ? "Debt payment" : "Balance adjustment",
        note: String(fields.get("note") ?? ""),
        date: localDate(),
      });
      onClose();
    } catch (cause) {
      setError(financeError(cause));
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  const field =
    "mt-1 w-full rounded-lg border border-emerald-400/30 bg-[#04120d] p-2.5";

  return (
    <dialog
      ref={dialog}
      aria-labelledby="adjust-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!locked.current) onClose();
      }}
      className="fixed inset-0 m-auto w-[min(28rem,92vw)] rounded-2xl border border-emerald-400/30 bg-[#091914] p-6 text-emerald-50 backdrop:bg-black/70"
    >
      <h2 id="adjust-title" className="text-xl font-semibold">
        {title}
      </h2>
      <p className="mt-2 text-sm text-emerald-100/75">
        {settle ? "Outstanding" : "Current balance"} ·{" "}
        {php(balances[action.wallet])}
      </p>

      <form className="mt-5 grid gap-4" onSubmit={submit}>
        {settle && (
          <label className="text-sm">
            Pay from
            <select
              className={field}
              value={funding}
              onChange={(event) =>
                setFunding(event.target.value as AssetWallet)
              }
            >
              {walletIds
                .filter((id) => id !== "spaylaterPayable")
                .map((id) => (
                  <option key={id} value={id}>
                    {walletNames[id]} · {php(balances[id])}
                  </option>
                ))}
            </select>
          </label>
        )}

        <label className="text-sm">
          Amount (₱)
          <input
            name="amount"
            autoFocus
            required
            type="number"
            step="0.01"
            min="0.01"
            inputMode="decimal"
            className={field}
          />
        </label>
        <label className="text-sm">
          Note (optional)
          <input name="note" maxLength={240} className={field} />
        </label>
        {error && (
          <p role="alert" className="text-sm text-amber-200">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className={smallButton}
          >
            Cancel
          </button>
          <button
            disabled={busy}
            className="rounded-xl bg-emerald-200 px-4 py-2 font-semibold text-emerald-950"
          >
            {busy ? "Saving…" : settle ? "Record payment" : "Save adjustment"}
          </button>
        </div>
      </form>
    </dialog>
  );
}

export default function WalletGrid({
  balances,
}: {
  balances: Balances | null;
}) {
  const prefs = useRecords<Preferences>("preferences").rows?.wallets;
  const [message, say] = useState("");
  const [action, setAction] = useState<Action | null>(null);

  return (
    <>
      <details className="student-card">
        <summary>Customize wallets</summary>
        <form
          key={JSON.stringify(prefs)}
          onSubmit={async (e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            const aliases = Object.fromEntries(
              walletIds.map((id) => [id, String(form.get(id) || "").trim()]),
            );
            const muted = walletIds.filter((id) => form.has("hide" + id));
            try {
              await setDoc(
                doc(ownerCollection("preferences"), "wallets"),
                { aliases, muted, hideCard: form.has("overview") },
                { merge: true },
              );
              say("Saved");
            } catch {
              say("Could not save wallets.");
            }
          }}
        >
          <p>
            Hidden cards still count toward net worth and remain available in
            transaction history and shortcuts.
          </p>
          {walletIds.map((id) => (
            <div key={id}>
              <label>
                {walletNames[id]}
                <input
                  name={id}
                  maxLength={45}
                  defaultValue={prefs?.aliases?.[id]}
                />
              </label>
              <label>
                <input
                  type="checkbox"
                  name={"hide" + id}
                  defaultChecked={prefs?.muted?.includes(id)}
                />
                Hide card
              </label>
            </div>
          ))}
          <label>
            <input
              type="checkbox"
              name="overview"
              defaultChecked={prefs?.hideCard}
            />
            Hide Wallet on Overview
          </label>
          <button>Save wallets</button>
          <p role="status">{message}</p>
        </form>
      </details>
      <div className="grid gap-3 sm:grid-cols-2">
        {walletIds
          .filter((id) => !prefs?.muted?.includes(id))
          .map((wallet) => (
            <article
              key={wallet}
              aria-label={walletNames[wallet]}
              style={{ background: cardColors[wallet] }}
              className="wallet-tile relative isolate flex min-h-56 flex-col items-start justify-between gap-5 overflow-hidden rounded-2xl border border-white/20 p-5 text-white shadow-lg"
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -right-16 -bottom-32 -z-10 size-72 rounded-full border-[22px] border-white/5 outline-1 outline-offset-8 outline-white/10"
              />
              {prefs?.aliases?.[wallet] ? (
                <h3 className="text-xl font-bold">{prefs.aliases[wallet]}</h3>
              ) : (
                <WalletBrand wallet={wallet} />
              )}

              <div>
                <p className="text-sm text-white/85">
                  {wallet === "spaylaterPayable"
                    ? "Amount To Pay"
                    : wallet === "cash"
                      ? "Cash on hand"
                      : "Current balance"}
                </p>
                <p className="break-all text-3xl font-semibold tracking-tight tabular-nums">
                  {balances ? php(balances[wallet]) : "—"}
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                {(["increase", "decrease"] as const).map((kind) => (
                  <button
                    key={kind}
                    type="button"
                    disabled={!balances}
                    aria-label={`${kind} ${walletNames[wallet]} balance`}
                    onClick={() => setAction({ kind, wallet })}
                    className={smallButton}
                  >
                    {kind === "increase" ? "+" : "−"}
                  </button>
                ))}
                {wallet === "spaylaterPayable" && (
                  <button
                    type="button"
                    disabled={!balances?.spaylaterPayable}
                    onClick={() => setAction({ kind: "settlement", wallet })}
                    className={smallButton}
                  >
                    Pay / Settle
                  </button>
                )}
              </div>
            </article>
          ))}
      </div>

      {action && balances && (
        <AdjustmentDialog
          action={action}
          balances={balances}
          onClose={() => setAction(null)}
        />
      )}
    </>
  );
}
