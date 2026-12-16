import {
  clockLabel,
  weekdays,
} from "@/data/schedule";

import {
  itemTime,
  type PlannerItem,
} from "@/hooks/usePlanner";

import type { Context } from "@/hooks/useSeraaaContext";

import type {
  Answer,
  Mood,
} from "./types";

type Actions = {
  mute(): void;
  mini(value: boolean): void;
  go(hash: string): void;
};

const routes = new Map([
  ["overview", "overview"],
  ["dashboard", "overview"],
  ["home", "overview"],
  ["wallet", "expenses"],
  ["expenses", "expenses"],
  ["calendar", "calendar"],
  ["schedule", "schedule"],
  ["outputs", "outputs"],
  ["grades", "grades"],
  ["attendance", "attendance"],
  ["academics", "schedule"],
  ["focus", "focus"],
  ["study planner", "study-plan"],
  ["habits", "habits"],
  ["study", "study-plan"],
  ["study plan", "study-plan"],
  ["wallet plan", "wallet-plan"],
  ["wallet insights", "wallet-insights"],
  ["notes", "notes"],
  ["projects", "projects"],
  ["archive", "archive"],
  ["settings", "settings"],
  ["search", "search"],
  ["weekly report", "reports"],
  ["weekly reports", "reports"],
  ["reports", "reports"],
  ["last weeks report", "last-week"],
]);

export const clean = (text: string) =>
  text
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(
      /^(?:hey )?(?:sera+|sarah?)\s+/,
      "",
    )
    .replace(/^please | please$/g, "");

export function navigationTarget(q: string) {
  q = q.replace(/^(?:can|could|would) you (?:please )?/, "");
  const target =
    /^(?:open|show|go to|take me to|buksan)(?: my| the| ang)? (.+)$/.exec(q)?.[1] ??
    (q === "go home" ? "home" : "");
  return routes.get(target);
}

function list(
  rows: PlannerItem[] | null | undefined,
  empty: string,
) {
  if (!rows) {
    return "That list isn't available yet.";
  }

  if (!rows.length) return empty;

  const text = rows
    .slice(0, 3)
    .map(
      (item) =>
        item.title.slice(0, 80) +
        " on " +
        item.when.slice(0, 10) +
        " at " +
        clockLabel(item.when.slice(11)),
    )
    .join(", ");

  return (
    text +
    (
      rows.length > 3
        ? ", plus " +
          (rows.length - 3) +
          " more."
        : "."
    )
  );
}

export async function local(
  raw: string,
  context: Context,
  actions: Actions,
): Promise<Answer | null> {
  const q = clean(raw);

  const say = (
    reply: string,
    mood: Mood = "neutral",
  ): Answer => ({
    reply,
    mood,
  });

  // Voice controls

  if (
    /^(mute( yourself)?|stop listening|stop talking|be quiet|tahimik muna)$/.test(q)
  ) {
    actions.mute();

    return say(
      "Muted. I'll keep it to text.",
    );
  }

  // Navigation

  const hash = navigationTarget(q);

  if (hash) {
    actions.go(hash);

    return say(
      "Opening " +
        (
          hash === "expenses"
            ? "Wallet"
            : hash
        ) +
        ".",
      "happy",
    );
  }

  // Widget controls

  if (
    /^(minimize|hide yourself|expand|show yourself)$/.test(q)
  ) {
    const mini =
      /^(minimize|hide)/.test(q);

    actions.mini(mini);

    return say(
      mini
        ? "Going small."
        : "Back at full size.",
      "happy",
    );
  }

  // Identity

  if (
    /^(who are you|whats your name|what is your name|sino ka|ano pangalan mo)$/.test(q)
  ) {
    return say(
      "I'm Seraaa, Alwyn's engineering lab partner inside Emerald Command Center.",
      "happy",
    );
  }

  // Current time

  if (
    /^(what time is it( now)?|time|anong oras na)$/.test(q)
  ) {
    return say(
      new Date().toLocaleTimeString(
        "en-PH",
        {
          timeZone: "Asia/Manila",
          hour: "numeric",
          minute: "2-digit",
        },
      ) + " in Manila.",
    );
  }

  // Current date

  if (
    /^(whats todays date|what is todays date|what day is it|date today|anong petsa ngayon)$/.test(q)
  ) {
    return say(
      weekdays[context.day] +
        ", " +
        context.today +
        ".",
    );
  }

  // Current application page

  if (
    /^(where am i|what page am i on)$/.test(q)
  ) {
    return say(
      "You're on " + context.page + ".",
    );
  }

  // Greetings

  if (
    /^(hi|hello|good morning|good evening|nandiyan ka|kumusta)$/.test(q)
  ) {
    return say(
      q.includes("ka")
        ? "Nandito ako, Boss. Anong kailangan natin?"
        : "Hey, Alwyn. What's on the bench today?",
      "happy",
    );
  }

  // Wallet and spending information

  if (
    /\b(balance|balances|gcash|cash|gotyme|spaylater|net worth|spent|spending|expenses|gastos|pera|money left|broke)\b|money do i have/.test(q)
  ) {
    if (
      /\b(last|yesterday|kahapon|previous|past|tomorrow|year)\b/.test(q)
    ) {
      return say(
        "I can check spending today, this week or this month.",
      );
    }

    try {
      return say(
        await context.money(q),
      );
    } catch {
      return say(
        "I couldn't verify that figure. Check the connection and Firestore index.",
      );
    }
  }

  const tomorrow =
    /tomorrow|bukas/.test(q);

  const date = tomorrow
    ? context.shift(1)
    : context.today;

  // School schedule

  if (
    /\b(class|classes|subject|subjects|schedule|klase)\b/.test(q) &&
    !/explain|programming|javascript|typescript|python|java|c plus/.test(q)
  ) {
    if (!context.classes) {
      return say(
        "The timetable isn't available yet.",
      );
    }

    if (
      /next|susunod/.test(q) &&
      !tomorrow
    ) {
      const next = context.next;

      return say(
        next
          ? next.subject +
              " is next, " +
              weekdays[next.day] +
              " at " +
              clockLabel(next.start) +
              "."
          : "No classes scheduled.",
      );
    }

    const rows = context.classes.filter(
      (slot) =>
        slot.day ===
        (context.day + Number(tomorrow)) % 7,
    );

    return say(
      (tomorrow ? "Tomorrow" : "Today") +
        (
          rows.length
            ? " you have " +
              rows
                .map(
                  (slot) =>
                    slot.subject +
                    " at " +
                    clockLabel(slot.start),
                )
                .join(", ") +
              "."
            : " is clear of classes."
        ),
      rows.length
        ? "neutral"
        : "happy",
    );
  }

  // Priority recommendations

  if (
    /prioriti[sz]e|what should i do|unahin/.test(q)
  ) {
    const first = context.pending?.[0];

    return say(
      !context.pending
        ? "Outputs are still loading."
        : first
          ? "By deadline, start with " +
            list([first], "")
          : "No unfinished outputs.",
      "thinking",
    );
  }

  // Outputs and deadlines

  if (
    /deadlines?|outputs?|tasks?|unfinished|havent (i )?finished|submissions?|due tomorrow|due today|overdue/.test(q)
  ) {
    if (
      !context.rows ||
      !context.pending
    ) {
      return say(
        "I don't have a complete output list yet.",
      );
    }

    const done =
      /completed|done/.test(q);

    let rows = done
      ? context.rows.filter(
          (item) =>
            item.status === "Done",
        )
      : context.pending;

    if (/overdue|late/.test(q)) {
      rows = rows.filter(
        (item) =>
          itemTime(item) < context.now,
      );
    }

    if (
      /today|tomorrow|bukas|ngayon/.test(q)
    ) {
      rows = rows.filter(
        (item) =>
          item.when.startsWith(date),
      );
    }

    if (/how many|ilan/.test(q)) {
      return say(
        rows.length + " matching outputs.",
      );
    }

    return say(
      list(
        rows,
        "No matching outputs.",
      ),
      rows.length
        ? "neutral"
        : "happy",
    );
  }

  // Calendar and activities

  if (
    /agenda|activit(y|ies)|events?|reminders?/.test(q)
  ) {
    const rows = context.agenda?.filter(
      (item) =>
        (
          item.kind === "activity" ||
          /agenda|reminder/.test(q)
        ) &&
        (
          tomorrow
            ? item.when.startsWith(date)
            : /today/.test(q)
              ? item.when.startsWith(
                  context.today,
                )
              : itemTime(item) >= context.now
        ),
    );

    return say(
      list(
        /next/.test(q)
          ? rows?.slice(0, 1)
          : rows,
        "Nothing scheduled in that window.",
      ),
    );
  }

  // Forward general conversations to Gemini.

  return null;
}

// Proactive personality reactions

export function reaction(
  context: Context,
  previousPending: number | null,
  seen: (id: string) => boolean,
  name = "Alwyn",
): {
  id: string;
  answer: Answer;
} | null {
  const make = (
    id: string,
    mood: Mood,
    reply: string,
  ) => ({
    id,
    answer: {
      mood,
      reply,
    },
  });

  // All outputs completed

  if (
    previousPending &&
    context.pending?.length === 0 &&
    context.rows?.length &&
    context.rows.every(
      (item) => item.status === "Done",
    )
  ) {
    return make(
      "completed-" + context.today,
      "happy",
      "All outputs done, Chief. Suspiciously productive.",
    );
  }

  // Upcoming activity within 15 minutes

  const approaching =
    context.agenda?.find(
      (item) =>
        itemTime(item) > context.now &&
        itemTime(item) - context.now <=
          900_000 &&
        !seen(item.source + "-" + item.id + "-" + item.when),
    );

  if (approaching) {
    const minutes = Math.ceil(
      (
        itemTime(approaching) -
        context.now
      ) / 60_000,
    );

    return make(
      approaching.source +
        "-" +
        approaching.id +
        "-" +
        approaching.when,
      "thinking",
      approaching.title.slice(0, 100) +
        " is coming up in " +
        minutes +
        (minutes === 1 ? " minute, " : " minutes, ") + name + ".",
    );
  }

  // Use Manila time for the daily briefing and Sunday recap.

  const hour = new Date(
    context.now + 28_800_000,
  ).getUTCHours();

  const briefing = "briefing-" + context.today;
  if (hour >= 5 && hour < 12 && !seen(briefing)) {
    return make(briefing, "happy", "Good morning.");
  }

  const deadline = context.pending?.find((item) => {
    const wait = itemTime(item) - context.now;
    return wait > 900_000 && wait <= 6 * 3600_000 &&
      !seen("due-" + item.id + "-" + item.when);
  });
  if (deadline) {
    return make("due-" + deadline.id + "-" + deadline.when, "thinking",
      deadline.title.slice(0, 80) + " is due at " + clockLabel(deadline.when.slice(11)) + ".");
  }
  if (context.day === 0 && hour >= 17) {
    return make("report-" + context.today, "happy", "Your weekly report is ready under More. Ask me for a weekly recap.");
  }
  if (hour < 3) {
    return make(
      "late-" + context.today,
      "sassy",
      "Still awake, Boss? Your sleep schedule would like a word.",
    );
  }

  if (seen(briefing)) return null;

  // Daily greeting

  return make(
    "welcome-" + context.today,
    "happy",
    "Welcome back, " + name + ". The command center is ready.",
  );
}