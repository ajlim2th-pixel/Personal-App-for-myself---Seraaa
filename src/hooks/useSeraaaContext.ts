"use client";

import type { View } from "@/components/FloatingNav";

import {
  schoolDate,
  schoolInstant,
} from "@/data/schedule";

import type { Planner } from "@/hooks/usePlanner";

import {
  php,
  walletIds,
  walletNames,
} from "@/hooks/useFinance";

import { ownerCollection } from "@/lib/firebase";

import {
  doc,
  getDocFromServer,
  getAggregateFromServer,
  getDocsFromServer,
  sum, where, query,
} from "firebase/firestore";

import { datedRecords } from "@/hooks/useRecords";
import type { Page } from "@/lib/seraaa/types";

export function useSeraaaContext(
  planner: Planner,
  view: View,
) {
  const page: Page =
    view === "Expenses" ? "Wallet" : view;

  const {
    week,
    now,
    today,
    activities,
    outputs,
  } = planner;

  const day = new Date(
    today + "T00:00Z",
  ).getUTCDay();

  const shift = (days: number) =>
    schoolDate(
      schoolInstant(today) +
        days * 86_400_000,
    );

  const rows = outputs.error
    ? null
    : outputs.items;

  const pending = rows?.filter(
    (item) => item.status !== "Done",
  );

  const events = activities.error
    ? null
    : activities.items;

  const agenda =
    rows && events
      ? planner.agenda.filter(
          (item) => item.status !== "Done",
        )
      : null;

  const classes = week.error
    ? null
    : week.slots;

  const next = classes
    ?.flatMap((slot) => {
      let offset =
        (slot.day - day + 7) % 7;

      if (
        !offset &&
        schoolInstant(today, slot.start) < now
      ) {
        offset = 7;
      }

      return [
        { ...slot, offset },
      ];
    })
    .sort(
      (a, b) =>
        a.offset - b.offset ||
        a.start.localeCompare(b.start),
    )[0];

  async function money(question: string) {
    if (!navigator.onLine) {
      return "I need a connection to check live wallet figures.";
    }

    const spending =
      /spent|spending|gastos|expenses/.test(
        question,
      );

    if (spending) {
      const start =
        /month|buwan/.test(question)
          ? today.slice(0, 8) + "01"
          : /week|linggo/.test(question)
            ? shift(-((day + 6) % 7))
            : today;

      const ref = query(
        ownerCollection("expenses"),
        where("kind", "==", "expense"),
        where("date", ">=", start),
        where("date", "<=", today),
      );

      let cents: number;
      try {
        const snapshot = await getAggregateFromServer(ref, { cents: sum("cents") });
        cents = snapshot.data().cents;
      } catch (error) {
        if ((error as { code?: string }).code !== "failed-precondition") throw error;
        // A date-only query also works before the aggregate index is ready.
        const rows = await getDocsFromServer(datedRecords("expenses", start, today));
        cents = rows.docs.reduce((total, row) => {
          const entry = row.data();
          return total + (entry.kind === "expense" ? entry.cents : 0);
        }, 0);
      }

      return (
        "From " +
        start +
        " through " +
        today +
        ", logged expenses total " +
        php(cents) +
        "."
      );
    }

    const snapshot = await getDocFromServer(
      doc(
        ownerCollection("accounts"),
        "walletBalances",
      ),
    );

    const data = snapshot.data();

    if (
      !data ||
      !walletIds.every(
        (id) =>
          Number.isSafeInteger(data[id]) &&
          data[id] >= 0,
      )
    ) {
      return "I don't have verified wallet balances yet.";
    }

    const wallet = walletIds.find((id) =>
      question.includes(
        id === "spaylaterPayable"
          ? "spaylater"
          : id,
      ),
    );

    if (wallet) {
      return (
        walletNames[wallet] +
        (
          wallet === "spaylaterPayable"
            ? " payable is "
            : " holds "
        ) +
        php(data[wallet]) +
        "."
      );
    }

    const total =
      data.cash +
      data.gcash +
      data.gotyme;

    return (
      "Your cash and bank wallets hold " +
      php(total) +
      ". After SPayLater, net worth is " +
      php(total - data.spaylaterPayable) +
      "."
    );
  }

  return {
    page,
    today,
    now,
    day,
    shift,
    classes,
    rows,
    pending,
    events,
    agenda,
    next,
    money,
  };
}

export type Context =
  ReturnType<typeof useSeraaaContext>;