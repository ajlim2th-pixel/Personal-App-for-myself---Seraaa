export const moods = [
  "neutral",
  "happy",
  "thinking",
  "sassy",
] as const;

export type Mood = (typeof moods)[number];

export type Answer = {
  mood: Mood;
  reply: string;
};

export type Line = {
  role: "user" | "assistant";
  content: string;
};

export type Page =
  | "Overview"
  | "Wallet"
  | "Calendar"
  | "Schedule"
  | "Outputs"
  | "Grades"
  | "Attendance"
  | "Focus"
  | "More";

export type ChatRequest = {
  message: string;
  history: Line[];
  appContext: {
    currentPage: Page;
    currentTime: string;
  };
};

export const defaults = {
  wake: false,
  lang: "en-US",
  voice: "",
  rate: 1.03,
  pitch: 1.05,
  proactive: false,
  animate: true,
  cloud: false,
  cooldown: 650,
};

export type Prefs = typeof defaults;

export function valid(
  value: unknown,
): value is Answer {
  if (
    !value ||
    typeof value !== "object" ||
    !("reply" in value) ||
    !("mood" in value)
  ) {
    return false;
  }

  return (
    moods.some((mood) => mood === value.mood) &&
    typeof value.reply === "string" &&
    !!value.reply.trim() &&
    value.reply.length <= 1400 &&
    !/[{}*`]|^\s*\[|\p{Extended_Pictographic}|^\s*(?:#|[-•] )/mu.test(
      value.reply,
    )
  );
}

export function restorePreferences(
  raw: string | null,
): Prefs {
  const result = { ...defaults };

  if (!raw) return result;

  try {
    const saved: unknown = JSON.parse(raw);

    if (!saved || typeof saved !== "object") {
      return result;
    }

    const data = saved as Record<string, unknown>;

    for (const key of [
      "wake",
      "proactive",
      "animate",
      "cloud",
    ] as const) {
      if (typeof data[key] === "boolean") {
        result[key] = data[key];
      }
    }

    if (
      data.lang === "en-US" ||
      data.lang === "en-PH" ||
      data.lang === "fil-PH"
    ) {
      result.lang = data.lang;
    }

    if (
      typeof data.voice === "string" &&
      data.voice.length <= 500
    ) {
      result.voice = data.voice;
    }

    if (
      typeof data.rate === "number" &&
      Number.isFinite(data.rate)
    ) {
      result.rate = Math.max(
        0.7,
        Math.min(1.5, data.rate),
      );
    }

    if (
      typeof data.pitch === "number" &&
      Number.isFinite(data.pitch)
    ) {
      result.pitch = Math.max(
        0.7,
        Math.min(1.4, data.pitch),
      );
    }

    if (
      typeof data.cooldown === "number" &&
      Number.isFinite(data.cooldown)
    ) {
      result.cooldown = Math.max(
        350,
        Math.min(2000, data.cooldown),
      );
    }
  } catch {
    return result;
  }

  return result;
}
