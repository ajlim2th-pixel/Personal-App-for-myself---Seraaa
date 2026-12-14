import type {
  Mood,
  Prefs,
} from "./types";

export type SpeechSegment = {
  text: string;
  rate: number;
  pitch: number;
  pause: number;
};

type EmotionProfile = {
  rate: number;
  pitch: number;
  pause: number;
};

const profiles: Record<Mood, EmotionProfile> = {
  neutral: {
    rate: 0.98,
    pitch: 1,
    pause: 170,
  },

  happy: {
    rate: 1.035,
    pitch: 1.055,
    pause: 120,
  },

  thinking: {
    rate: 0.93,
    pitch: 0.975,
    pause: 270,
  },

  sassy: {
    rate: 0.955,
    pitch: 0.965,
    pause: 220,
  },
};

const characterMoods = new WeakMap<
  object,
  Mood
>();

export function setCharacterMood(
  key: object,
  mood: Mood
) {
  characterMoods.set(key, mood);
}

export function getCharacterMood(
  key: object
): Mood {
  return (
    characterMoods.get(key) ??
    "neutral"
  );
}

function clamp(
  value: number,
  min: number,
  max: number
) {
  return Math.min(
    max,
    Math.max(min, value)
  );
}

function formatPesoAmount(
  amount: string
): string {
  const normalized = amount.replace(
    /,/g,
    ""
  );

  const value = Number(normalized);

  if (!Number.isFinite(value)) {
    return amount;
  }

  const totalCentavos =
    Math.round(value * 100);

  const pesos = Math.floor(
    totalCentavos / 100
  );

  const centavos =
    totalCentavos % 100;

  const pesoText =
    pesos === 1
      ? "1 peso"
      : `${pesos} pesos`;

  const centavoText =
    centavos === 1
      ? "1 centavo"
      : `${centavos} centavos`;

  if (
    pesos === 0 &&
    centavos > 0
  ) {
    return centavoText;
  }

  if (centavos === 0) {
    return pesoText;
  }

  return `${pesoText} and ${centavoText}`;
}

export function normalizeSpeech(
  input: string,
  language: string
): string {
  let text = input
    .replace(
      /https?:\/\/\S+/gi,
      "link"
    )
    .replace(
      /[{}[\]`*]/g,
      ""
    )
    .replace(
      /[\u200B-\u200D\uFEFF]/g,
      ""
    )
    .replace(
      /\s+/g,
      " "
    )
    .trim();

  if (/^en/i.test(language)) {
    text = text
      .replace(
        /(?:₱|PHP\s*|\bpesos?\s+)(\d[\d,]*(?:\.\d{1,2})?)(?![\d.])/gi,
        (_, amount: string) =>
          formatPesoAmount(amount)
      )
      .replace(
        /(\d[\d,]*\.\d{1,2})\s+pesos?\b/gi,
        (_, amount: string) =>
          formatPesoAmount(amount)
      )
      .replace(
        /\bGCash\b/gi,
        "G Cash"
      )
      .replace(
        /\bGoTyme\b/gi,
        "Go Time"
      )
      .replace(
        /\bSPayLater\b/gi,
        "S Pay Later"
      )
      .replace(
        /\bAI\b/g,
        "A I"
      )
      .replace(
        /\bAPI\b/g,
        "A P I"
      )
      .replace(
        /\bCPU\b/g,
        "C P U"
      )
      .replace(
        /\bGPU\b/g,
        "G P U"
      )
      .replace(
        /\bCPE\b/gi,
        "C P E"
      )
      .replace(
        /\bCOE\b/gi,
        "C O E"
      )
      .replace(
        /\bSTS\b/g,
        "S T S"
      )
      .replace(
        /\bRPH\b/g,
        "R P H"
      )
      .replace(
        /\bSeraaa\b/gi,
        "Sarah"
      );
  }

  return text
    .replace(
      /\s*[—–]\s*/g,
      ", "
    )
    .replace(
      /\s+/g,
      " "
    )
    .trim();
}

function splitLongSentence(
  input: string
): string[] {
  const maximumLength = 190;

  if (input.length <= maximumLength) {
    return [input];
  }

  const result: string[] = [];

  let remaining = input;

  while (
    remaining.length >
    maximumLength
  ) {
    const part = remaining.slice(
      0,
      maximumLength
    );

    const punctuation = Math.max(
      part.lastIndexOf(", "),
      part.lastIndexOf("; "),
      part.lastIndexOf(": ")
    );

    const space =
      part.lastIndexOf(" ");

    let cut =
      punctuation >= 85
        ? punctuation + 1
        : space;

    if (cut < 40) {
      cut = maximumLength;
    }

    result.push(
      remaining.slice(0, cut).trim()
    );

    remaining = remaining
      .slice(cut)
      .trim();
  }

  if (remaining) {
    result.push(remaining);
  }

  return result;
}

function splitSentences(
  text: string,
  language: string
): string[] {
  let sentences: string[];

  try {
    const segmenter =
      new Intl.Segmenter(
        language,
        {
          granularity: "sentence",
        }
      );

    sentences = Array.from(
      segmenter.segment(text),
      (item) =>
        item.segment.trim()
    );
  } catch {
    sentences = text.split(
      /(?<=[.!?])\s+/
    );
  }

  return sentences
    .flatMap(splitLongSentence)
    .map((item) => item.trim())
    .filter(Boolean);
}

function getPause(
  text: string,
  mood: Mood
): number {
  const base = profiles[mood].pause;

  if (/[.…]{2,}$|…$/.test(text)) {
    return base + 260;
  }

  if (/\?$/.test(text)) {
    return base + 80;
  }

  if (/!$/.test(text)) {
    return Math.max(
      90,
      base - 25
    );
  }

  if (/[,;:]$/.test(text)) {
    return Math.round(
      base * 0.65
    );
  }

  return base;
}

export function createSpeechSegments(
  input: string,
  mood: Mood,
  prefs: Prefs
): SpeechSegment[] {
  const text = normalizeSpeech(
    input,
    prefs.lang
  );

  if (!text) {
    return [];
  }

  const sentences = splitSentences(
    text,
    prefs.lang
  );

  const profile = profiles[mood];

  return sentences.map(
    (sentence, index) => {
      let rate =
        prefs.rate * profile.rate;

      let pitch =
        prefs.pitch * profile.pitch;

      const question =
        /\?$/.test(sentence);

      const excited =
        /!$/.test(sentence);

      const thoughtful =
        /^(hmm|well|actually|let me see|let me think|interesting)\b/i.test(
          sentence
        );

      const containsAmount =
        /\b(pesos?|centavos?)\b/i.test(
          sentence
        );

      const variation =
        index % 3 === 0
          ? 0
          : index % 3 === 1
            ? 0.012
            : -0.012;

      rate += variation;

      pitch += variation * 0.7;

      if (question) {
        pitch += 0.035;

        rate -= 0.015;
      }

      if (excited) {
        pitch += 0.025;

        rate += 0.015;
      }

      if (thoughtful) {
        rate -= 0.045;

        pitch -= 0.015;
      }

      if (containsAmount) {
        rate -= 0.035;
      }

      if (
        sentence.length > 120
      ) {
        rate += 0.015;
      }

      return {
        text: sentence,

        rate: clamp(
          rate,
          0.7,
          1.5
        ),

        pitch: clamp(
          pitch,
          0.6,
          1.4
        ),

        pause: getPause(
          sentence,
          mood
        ),
      };
    }
  );
}

export function selectExpressiveVoice(
  voices: SpeechSynthesisVoice[],
  prefs: Prefs
): SpeechSynthesisVoice | null {
  if (!voices.length) {
    return null;
  }

  const selected = voices.find(
    (voice) =>
      voice.voiceURI === prefs.voice
  );

  if (selected) {
    return selected;
  }

  const language =
    prefs.lang.toLowerCase();

  const baseLanguage =
    language.split("-")[0];

  const preferredNames = [
    "microsoft aria",
    "microsoft jenny",
    "microsoft ana",
    "google us english",
    "samantha",
    "microsoft zira",
  ];

  function score(
    voice: SpeechSynthesisVoice
  ) {
    const name =
      voice.name.toLowerCase();

    const lang =
      voice.lang.toLowerCase();

    let points = 0;

    if (lang === language) {
      points += 100;
    } else if (
      lang.split("-")[0] === baseLanguage
    ) {
      points += 60;
    }

    if (
      name.includes("natural") ||
      name.includes("neural")
    ) {
      points += 30;
    }

    const preferred =
      preferredNames.findIndex(
        (item) => name.includes(item)
      );

    if (preferred !== -1) {
      points +=
        25 - preferred * 3;
    }

    if (voice.default) {
      points += 4;
    }

    return points;
  }

  return (
    [...voices].sort(
      (a, b) => score(b) - score(a)
    )[0] ?? null
  );
}