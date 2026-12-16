export type Goal = {
  kind: "goal";
  name: string;
  amount: number;
  saved: number;
};
export type Bill = {
  kind: "bill";
  name: string;
  amount: number;
  next: string;
  anchor: number;
};
export type Dates = { kind: "dates"; allowance: string; spay: string };
export type Plan = Goal | Bill | Dates;

export function monthShift(month: string, offset: number) {
  const [year, m] = month.split("-").map(Number);
  return new Date(Date.UTC(year, m - 1 + offset, 1)).toISOString().slice(0, 7);
}
export function advance(date: string, anchor: number) {
  const month = monthShift(date.slice(0, 7), 1);
  const last = new Date(
    Date.parse(monthShift(month, 1) + "-01") - 86400000,
  ).getUTCDate();
  return month + "-" + String(Math.min(last, anchor)).padStart(2, "0");
}

export function budget(plan: Plan[], today: string, net: number) {
  const dates = plan.find((item): item is Dates => item.kind === "dates");
  const days = dates?.allowance
    ? Math.round((Date.parse(dates.allowance) - Date.parse(today)) / 86400000)
    : 0;
  const saved = plan.reduce(
    (sum, item) => sum + (item.kind === "goal" ? item.saved : 0),
    0,
  );
  let bills = 0;
  for (const item of plan) {
    if (item.kind !== "bill" || !dates?.allowance || days <= 0) continue;
    for (
      let due = item.next;
      due < dates.allowance;
      due = advance(due, item.anchor)
    ) {
      bills += item.amount;
    }
  }
  const available = net - saved - bills;
  return {
    days,
    saved,
    bills,
    available,
    daily: days > 0 ? Math.max(0, Math.floor(available / days)) : null,
  };
}

export function monthlyTotals(
  rows: { kind: string; cents: number; date: string; category: string }[],
) {
  let income = 0,
    spent = 0;
  const categories = new Map<string, number>();
  const daily = new Map<string, number>();
  for (const row of rows) {
    if (row.kind === "income") income += row.cents;
    if (row.kind !== "expense") continue;
    spent += row.cents;
    const name = row.category.trim().toLowerCase() || "general";
    categories.set(name, (categories.get(name) ?? 0) + row.cents);
    daily.set(row.date, (daily.get(row.date) ?? 0) + row.cents);
  }
  return {
    income,
    spent,
    daily,
    categories: [...categories].sort((a, b) => b[1] - a[1]),
  };
}
