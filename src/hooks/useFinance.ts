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

import {
  getOwnerFirestore,
  ownerCollection,
} from "@/lib/firebase";

const debt = "spaylaterPayable";

export const walletIds = [
  "gotyme",
  "gcash",
  "cash",
  debt,
] as const;

export type WalletId =
  (typeof walletIds)[number];

export type AssetWallet =
  Exclude<WalletId, typeof debt>;

export type Balances =
  Record<WalletId, number>;

export const walletNames = {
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

export type EntryKind =
  (typeof entryKinds)[number];

export const kindLabels = {
  expense: "Expense",
  income: "Income",
  increase: "Balance increase",
  decrease: "Balance decrease",
  settlement: "SPayLater payment",
};

export interface FinanceInput {
  kind: EntryKind;
  wallet: WalletId;
  amount: string;
  category: string;
  note: string;
  date: string;
}

type RecordData = Omit<
  FinanceInput,
  "amount"
> & {
  cents: number;
};

export type FinanceEntry = RecordData & {
  id: string;
  revision: number;
};

const max = 99_999_999_999_999;

const currency = new Intl.NumberFormat(
  "en-PH",
  {
    style: "currency",
    currency: "PHP",
  },
);

export const php = (cents: number) =>
  currency.format(cents / 100);

export function localDate(d = new Date()) {
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}

export function financeError(e: unknown) {
  if (
    e &&
    typeof e === "object" &&
    "code" in e
  ) {
    if (e.code === "unavailable") {
      return "Connect to the internet and try again.";
    }

    if (e.code === "permission-denied") {
      return "Access denied. Check the signed-in account.";
    }
  }

  return e instanceof Error
    ? e.message
    : "Could not save the transaction.";
}

function balancesOf(
  data?: DocumentData,
): Balances {
  const result: Balances = {
    gotyme: 0,
    gcash: 0,
    cash: 0,
    spaylaterPayable: 0,
  };

  if (!data) return result;

  for (const id of walletIds) {
    const n = data[id];

    if (
      !Number.isSafeInteger(n) ||
      n > max
    ) {
      throw new Error(
        "Invalid balance for " + walletNames[id],
      );
    }

    if (n < 0) {
      throw new Error(
        walletNames[id] +
          " would go below zero.",
      );
    }

    result[id] = n;
  }

  return result;
}

export function readFinanceEntry(
  id: string,
  data: DocumentData,
): FinanceEntry {
  const {
    kind,
    wallet,
    cents,
    category,
    note,
    date,
    revision = 0,
  } = data;

  if (
    !entryKinds.includes(kind) ||
    !walletIds.includes(wallet) ||
    !Number.isSafeInteger(cents) ||
    cents < 1 ||
    cents > max ||
    typeof category !== "string" ||
    typeof note !== "string" ||
    !Number.isSafeInteger(revision) ||
    revision < 0 ||
    typeof date !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    !Number.isFinite(Date.parse(date)) ||
    new Date(date).toISOString().slice(0, 10) !== date
  ) {
    throw new Error(
      "Check the transaction amount, date and details.",
    );
  }

  if (
    wallet === debt &&
    (
      kind === "income" ||
      kind === "settlement"
    )
  ) {
    throw new Error(
      "Choose a bank or cash wallet.",
    );
  }

  return {
    id,
    kind,
    wallet,
    cents,
    category,
    note,
    date,
    revision,
  };
}

function prepare(
  input: FinanceInput,
): RecordData {
  const match =
    /^(\d+)(?:\.(\d{1,2}))?$/.exec(
      input.amount.trim(),
    );

  if (!match) {
    throw new Error(
      "Enter pesos with up to two decimal places.",
    );
  }

  const cents =
    Number(match[1]) * 100 +
    Number(
      (match[2] ?? "").padEnd(2, "0"),
    );

  const category = input.category.trim();
  const note = input.note.trim();

  if (!category || category.length > 50) {
    throw new Error(
      "Use a category of 1–50 characters.",
    );
  }

  if (note.length > 240) {
    throw new Error(
      "Keep the note within 240 characters.",
    );
  }

  const row = {
    kind: input.kind,
    wallet: input.wallet,
    cents,
    category,
    note,
    date: input.date,
  };

  readFinanceEntry("", row);

  return row;
}

/*
  direction = 1 applies a transaction.
  direction = -1 reverses a transaction.
*/

function apply(
  balances: Balances,
  row: RecordData,
  direction: 1 | -1,
) {
  const { kind, wallet } = row;

  const amount = row.cents * direction;

  if (kind === "settlement") {
    balances[wallet] -= amount;
    balances[debt] -= amount;
  } else if (
    kind === "decrease" ||
    (
      kind === "expense" &&
      wallet !== debt
    )
  ) {
    balances[wallet] -= amount;
  } else {
    balances[wallet] += amount;
  }
}

/*
  Creates, edits or deletes a transaction
  together with its wallet balance changes.
*/

async function commit(
  original: FinanceEntry | null,
  next: RecordData | null,
) {
  const db = getOwnerFirestore();

  const totals = doc(
    ownerCollection("accounts"),
    "walletBalances",
  );

  const rows = ownerCollection("expenses");

  const ref = original
    ? doc(rows, original.id)
    : doc(rows);

  const stamp = new Date().toISOString();

  await runTransaction(db, async (tx) => {
    const snapshot = await tx.get(totals);

    const balances = balancesOf(
      snapshot.data(),
    );

    let suffix = "/" + stamp + "/" + ref.id;

    if (original) {
      const saved = (
        await tx.get(ref)
      ).data();

      if (!saved || saved.deleted) {
        throw new Error(
          "This transaction was already deleted.",
        );
      }

      const current = readFinanceEntry(
        ref.id,
        saved,
      );

      const keys = Object.keys(
        current,
      ) as (keyof FinanceEntry)[];

      if (
        keys.some(
          (key) =>
            current[key] !== original[key],
        )
      ) {
        throw new Error(
          "This entry changed on another device. Close and reopen it.",
        );
      }

      if (!snapshot.exists()) {
        throw new Error(
          "Wallet balances are missing.",
        );
      }

      // Reverse the old transaction.

      apply(balances, current, -1);

      // Preserve the original ordering timestamp.

      if (
        typeof saved.sortKey === "string" &&
        saved.sortKey.startsWith(
          current.date + "/",
        )
      ) {
        suffix = saved.sortKey.slice(10);
      }
    }

    // Apply the replacement transaction.

    if (next) {
      apply(balances, next, 1);
    }

    // Validate the final balances before saving.

    tx.set(
      totals,
      balancesOf(balances),
      { merge: true },
    );

    if (next) {
      const row = {
        ...next,
        sortKey: next.date + suffix,
      };

      if (original) {
        tx.update(ref, {
          ...row,
          revision: original.revision + 1,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(ref, {
          ...row,
          revision: 0,
          createdAt: serverTimestamp(),
        });
      }
    } else if (
      ref.id.startsWith("iphone_")
    ) {
      /*
        Preserve the consumed Shortcut request ID.
        Remove transaction details and sortKey so
        the deleted entry disappears from the feed.
      */

      tx.set(ref, {
        deleted: true,
        deletedAt: serverTimestamp(),
      });
    } else {
      tx.delete(ref);
    }
  });
}

export async function saveFinanceEntry(
  input: FinanceInput,
  original?: FinanceEntry,
) {
  return commit(
    original ?? null,
    prepare(input),
  );
}

export function deleteFinanceEntry(
  original: FinanceEntry,
) {
  return commit(original, null);
}

export function useFinance(
  includeRecent: boolean,
) {
  const [balances, setBalances] =
    useState<Balances | null>(null);

  const [recent, setRecent] =
    useState<FinanceEntry[] | null>(null);

  const [cached, setCached] =
    useState(false);

  const [balanceError, setBalanceError] =
    useState("");

  const [feedError, setFeedError] =
    useState("");

  // Real-time wallet balances.

  useEffect(() => {
    const ref = doc(
      ownerCollection("accounts"),
      "walletBalances",
    );

    function fail(e: unknown) {
      setBalances(null);
      setBalanceError(financeError(e));
    }

    return onSnapshot(
      ref,
      { includeMetadataChanges: true },
      (snap) => {
        try {
          setCached(
            snap.metadata.fromCache,
          );

          setBalances(
            !snap.exists() &&
              snap.metadata.fromCache
              ? null
              : balancesOf(snap.data()),
          );

          setBalanceError("");
        } catch (e) {
          fail(e);
        }
      },
      fail,
    );
  }, []);

  // Bounded real-time transaction history.

  useEffect(() => {
    if (!includeRecent) return;

    const ref = query(
      ownerCollection("expenses"),
      orderBy("sortKey", "desc"),
      limit(20),
    );

    function fail(e: unknown) {
      setRecent(null);
      setFeedError(financeError(e));
    }

    return onSnapshot(
      ref,
      { includeMetadataChanges: true },
      (snap) => {
        try {
          const rows = snap.docs.map(
            (item) =>
              readFinanceEntry(item.id, item.data()),
          );

          setRecent(
            snap.empty &&
              snap.metadata.fromCache
              ? null
              : rows,
          );

          setFeedError("");
        } catch (e) {
          fail(e);
        }
      },
      fail,
    );
  }, [includeRecent]);

  const netWorth = balances
    ? balances.gotyme +
      balances.gcash +
      balances.cash -
      balances.spaylaterPayable
    : null;

  return {
    balances,
    recent,
    cached,
    netWorth,
    balanceError,
    feedError,
  };
}