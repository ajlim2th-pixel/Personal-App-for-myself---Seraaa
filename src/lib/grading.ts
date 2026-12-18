export const categories = [
  { label: "Term examinations", weight: 30, kinds: ["Exam"] },
  {
    label: "Performance tasks",
    weight: 30,
    kinds: [
      "Activity",
      "Exercise",
      "Project",
      "Culminating Outcome",
      "Performance Task",
      "Assignment",
      "Laboratory",
      "Other",
    ],
  },
  { label: "Quizzes", weight: 30, kinds: ["Quiz"] },
  {
    label: "Participation, recitation & attendance",
    weight: 10,
    kinds: ["Participation", "Recitation", "Attendance"],
  },
];
export const types = categories.flatMap((group) => group.kinds);

export type Policy = {
  weights: number[];
  drop: boolean;
  average: boolean;
  official: string;
  period: string;
  from: string;
  until: string;
};
export function standing(
  input: (Pick<Score, "kind" | "earned" | "possible"> & { date?: string })[],
  policy?: Policy,
) {
  let rows = input.filter(
    (s) =>
      !policy ||
      !s.date ||
      ((!policy.from || policy.from <= s.date) &&
        (!policy.until || s.date <= policy.until)),
  );
  const quizzes = rows
    .filter((s) => s.kind === "Quiz")
    .sort((a, b) => a.earned / a.possible - b.earned / b.possible);
  if (policy?.drop && quizzes.length > 1)
    rows = rows.filter((s) => s !== quizzes[0]);
  let coverage = 0;
  let points = 0;
  const breakdown = categories.map(
    ({ label, weight: original, kinds }, index) => {
      const weight = policy?.weights[index] ?? original;
      let earned = 0;
      let possible = 0;
      for (const row of rows) {
        if (!kinds.includes(row.kind)) continue;
        if (policy?.average) {
          earned += row.earned / row.possible;
          possible++;
          continue;
        }
        earned += Math.round(row.earned * 100);
        possible += Math.round(row.possible * 100);
      }
      const rate = possible ? earned / possible : null;
      if (rate !== null) {
        coverage += weight;
        points += weight * rate;
      }
      return { label, weight, rate };
    },
  );
  return {
    breakdown,
    coverage,
    value: coverage ? Number(((points * 100) / coverage).toFixed(10)) : 0,
  };
}

export type Score = {
  id: string;
  title: string;
  kind: string;
  date: string;
  earned: number;
  possible: number;
  created: number;
};

export function simulate(
  rows: Score[],
  goal: number,
  kind: string,
  possible: number,
  earned: number,
  policy?: Policy,
) {
  const project = (score: number) =>
    standing([...rows, { kind, possible, earned: score }], policy).value;
  const ceiling = project(possible);
  // Search hundredths of a point, the precision accepted by score entry.
  let low = 0,
    high = Math.round(possible * 100);
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (project(mid / 100) >= goal) high = mid;
    else low = mid + 1;
  }
  return {
    value: project(earned),
    ceiling,
    needed: ceiling < goal ? null : low / 100,
  };
}
