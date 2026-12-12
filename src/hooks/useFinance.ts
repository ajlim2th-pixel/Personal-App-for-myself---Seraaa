"use client";

import { useEffect, useState } from "react";
import {
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  type DocumentData,
} from "firebase/firestore";
import { getOwnerFirestore, ownerCollection } from "@/lib/firebase";

export const walletIds = ["gotyme", "gcash", "cash", "spaylaterPayable"] as const;
export type WalletId = (typeof walletIds)[number];
export type AssetWallet = Exclude<WalletId, "spaylaterPayable">;

export const walletNames: Record<WalletId, string> = {
  gotyme: "GoTyme Bank",
  gcash: "GCash",
  cash: "Cash",
  spaylaterPayable: "SPayLater",
};

export const entryKinds = [
  "expense",
  "income",
  "increase",
  "decrease",
  "settlement",
] as const;

export type EntryKind = (typeof entryKinds)[number];

export const kindLabels: Record<EntryKind, string> = {
  expense: "Expense",
  income: "Income",
  increase: "Balance increase",
  decrease: "Balance decrease",
  settlement: "SPayLater payment",
};

export type Balances = Record<WalletId, number>;

export interface FinanceInput {
  kind: EntryKind;
  wallet: WalletId;
  amount: string;
  category: string;
  note: string;
  date: string;
}

export interface FinanceEntry {
  id: string;
  kind: EntryKind;
  wallet: WalletId;
  cents: number;
  category: string;
  note: string;
  date: string;
}

const zero: Balances = {
  gotyme: 0,
  gcash: 0,
  cash: 0,
  spaylaterPayable: 0,
};

const currency = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP",
  minimumFractionDigits: 2,
});

// Keeps individual balances, their sum, and displayed centavos precise.
const maxCents = 99_999_999_999_999;

export function php(cents: number) {
  return currency.format(cents / 100);
}

export function localDate(date = new Date()) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value;
}

function amountInCents(value: string) {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(value.trim());
  if (!match) throw new Error("Enter a PHP amount with up to two decimal places.");

  const cents = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  if (!Number.isSafeInteger(cents) || cents < 1 || cents > maxCents) {
    throw new Error("Enter a positive amount within the supported range.");
  }
  return cents;
}

function readBalances(data: DocumentData | undefined): Balances {
  if (!data) return { ...zero };

  const result = { ...zero };
  for (const wallet of walletIds) {
    const value: unknown = data[wallet];
    if (
      typeof value !== "number" || !Number.isSafeInteger(value) ||
      value < 0 || value > maxCents
    ) {
      throw new Error(`Invalid saved balance for ${walletNames[wallet]}.`);
    }
    result[wallet] = value;
  }
  return result;
}

function readEntry(id: string, data: DocumentData): FinanceEntry {
  if (
    !entryKinds.includes(data.kind) ||
    !walletIds.includes(data.wallet) ||
    !Number.isSafeInteger(data.cents) ||
    data.cents <= 0 || data.cents > maxCents ||
    typeof data.category !== "string" ||
    typeof data.note !== "string" ||
    typeof data.date !== "string" || !validDate(data.date)
  ) {
    throw new Error("A saved transaction has an invalid format.");
  }

  return {
    id,
    kind: data.kind,
    wallet: data.wallet,
    cents: data.cents,
    category: data.category,
    note: data.note,
    date: data.date,
  };
}

export function financeError(error: unknown): string {
  if (error && typeof error === "object" && "code" in error) {
    if (error.code === "permission-denied") {
      return "Access denied. Check the signed-in owner, owner document, and published rules.";
    }
    if (error.code === "unavailable") {
      return "Connect to the internet to save this transaction.";
    }
  }
  return error instanceof Error ? error.message : "The finance request failed.";
}

function changeBalances(input: FinanceInput, cents: number, current: Balances) {
  const next = { ...current };
  const wallet = input.wallet;
  const payable = "spaylaterPayable";

  switch (input.kind) {
    case "settlement":
      if (wallet === payable) throw new Error("Choose a funding wallet.");
      if (cents > next[payable]) throw new Error("Payment exceeds the outstanding payable.");
      next[wallet] -= cents;
      next[payable] -= cents;
      break;
    case "income":
      if (wallet === payable) throw new Error("Income requires a cash or bank wallet.");
      next[wallet] += cents;
      break;
    case "expense":
      next[wallet] += wallet === payable ? cents : -cents;
      break;
    case "increase":
      next[wallet] += cents;
      break;
    case "decrease":
      next[wallet] -= cents;
      break;
  }

  for (const id of walletIds) {
    if (next[id] < 0) throw new Error(`Insufficient ${walletNames[id]} balance.`);
    if (next[id] > maxCents) throw new Error(`${walletNames[id]} exceeds the supported limit.`);
  }

  return next;
}

export async function saveFinanceEntry(input: FinanceInput) {
  const cents = amountInCents(input.amount);
  const category = input.category.trim();
  const note = input.note.trim();

  if (!walletIds.includes(input.wallet) || !entryKinds.includes(input.kind)) {
    throw new Error("Choose a valid wallet and transaction type.");
  }
  if (!category || category.length > 50) throw new Error("Use a category of 1–50 characters.");
  if (note.length > 240) throw new Error("Keep the note within 240 characters.");
  if (!validDate(input.date)) throw new Error("Choose a valid transaction date.");

  const db = getOwnerFirestore();
  const totals = doc(ownerCollection("accounts"), "walletBalances");
  const entry = doc(ownerCollection("expenses"));
  const sortKey = `${input.date}/${new Date().toISOString()}/${entry.id}`;

  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(totals);
    const next = changeBalances(input, cents, readBalances(snapshot.data()));

    transaction.set(totals, next, { merge: true });
    transaction.set(entry, {
      kind: input.kind,
      wallet: input.wallet,
      cents,
      category,
      note,
      date: input.date,
      sortKey,
      createdAt: serverTimestamp(),
    });
  });
}

export function useFinance(includeRecent: boolean) {
  const [balances, setBalances] = useState<Balances | null>(null);
  const [recent, setRecent] = useState<FinanceEntry[] | null>(null);
  const [cached, setCached] = useState(false);
  const [balanceError, setBalanceError] = useState("");
  const [feedError, setFeedError] = useState("");

  useEffect(() => {
    const ref = doc(ownerCollection("accounts"), "walletBalances");
    return onSnapshot(ref, { includeMetadataChanges: true }, (snapshot) => {
      try {
        // A cache miss while offline is an unknown balance.
        const unknown = !snapshot.exists() && snapshot.metadata.fromCache;
        setBalances(unknown ? null : readBalances(snapshot.data()));
        setCached(snapshot.metadata.fromCache);
        setBalanceError("");
      } catch (error) {
        setBalances(null);
        setBalanceError(financeError(error));
      }
    }, (error) => {
      setBalances(null);
      setBalanceError(financeError(error));
    });
  }, []);

  useEffect(() => {
    if (!includeRecent) return;

    const ref = query(ownerCollection("expenses"), orderBy("sortKey", "desc"), limit(20));
    return onSnapshot(ref, { includeMetadataChanges: true }, (snapshot) => {
      try {
        const rows = snapshot.docs.map((item) => readEntry(item.id, item.data()));
        setRecent(snapshot.empty && snapshot.metadata.fromCache ? null : rows);
        setFeedError("");
      } catch (error) {
        setRecent(null);
        setFeedError(financeError(error));
      }
    }, (error) => {
      setRecent(null);
      setFeedError(financeError(error));
    });
  }, [includeRecent]);

  const netWorth = balances
    ? balances.gotyme + balances.gcash + balances.cash - balances.spaylaterPayable
    : null;

  return { balances, recent, netWorth, cached, balanceError, feedError };
}