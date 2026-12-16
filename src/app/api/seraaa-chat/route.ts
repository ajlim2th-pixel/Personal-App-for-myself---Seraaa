import { randomUUID } from "node:crypto";

import {
  cert,
  getApps,
  initializeApp,
} from "firebase-admin/app";

import { getAuth } from "firebase-admin/auth";

import { Firestore } from "@google-cloud/firestore";

import {
  personality,
  responseSchema,
} from "@/lib/seraaa/personality";

import {
  valid,
  type Answer,
  type ChatRequest,
  type Line,
  type Page,
} from "@/lib/seraaa/types";

export const maxDuration = 45;

const PRIMARY = "gemini-3.5-flash-lite";

const FALLBACK = "gemini-3.1-flash-lite";

const pages: Page[] = [
  "Overview",
  "Wallet",
  "Calendar",
  "Schedule",
  "Outputs",
  "Grades",
  "Attendance",
  "Focus",
  "More",
];

const providerCooldown =
  new Map<string, number>();

let database: Firestore | undefined;

function respond(
  body: Answer,
  status = 200,
) {
  return Response.json(body, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
    },
  });
}

function failure(
  reply: string,
  status: number,
) {
  return respond(
    { mood: "neutral", reply },
    status,
  );
}

function services() {
  const projectId =
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;

  const raw =
    process.env.SHORTCUT_SERVICE_ACCOUNT;

  if (!projectId || !raw) {
    throw new Error(
      "Server configuration unavailable"
    );
  }

  const key = JSON.parse(raw);

  if (
    key.project_id !== projectId ||
    !key.client_email ||
    !key.private_key
  ) {
    throw new Error(
      "Invalid server credentials"
    );
  }

  const name = "seraaa-auth";

  const app =
    getApps().find(
      (item) => item.name === name
    ) ??
    initializeApp(
      {
        projectId,
        credential: cert({
          projectId,
          clientEmail: key.client_email,
          privateKey: key.private_key,
        }),
      },
      name,
    );

  database ??= new Firestore({
    projectId,
    credentials: {
      client_email: key.client_email,
      private_key: key.private_key,
    },
    preferRest: true,
  });

  return {
    auth: getAuth(app),
    db: database,
  };
}

function parseRequest(
  input: unknown,
): ChatRequest | null {
  if (!input || typeof input !== "object") {
    return null;
  }

  const data =
    input as Record<string, unknown>;

  if (
    typeof data.message !== "string" ||
    !data.message.trim() ||
    data.message.length > 800 ||
    !Array.isArray(data.history) ||
    data.history.length > 10
  ) {
    return null;
  }

  const history: Line[] = [];

  for (const row of data.history) {
    if (
      !row ||
      typeof row !== "object" ||
      !["user", "assistant"].includes(row.role) ||
      typeof row.content !== "string" ||
      row.content.length > 1400
    ) {
      return null;
    }

    history.push({
      role: row.role,
      content: row.content,
    });
  }

  const context = data.appContext;

  if (
    !context ||
    typeof context !== "object"
  ) {
    return null;
  }

  const page = (
    context as Record<string, unknown>
  ).currentPage;

  if (
    typeof page !== "string" ||
    !pages.includes(page as Page)
  ) {
    return null;
  }

  return {
    message: data.message.trim(),
    history,
    appContext: {
      currentPage: page as Page,
      currentTime: new Date().toISOString(),
    },
  };
}

async function acquire(
  db: Firestore,
  uid: string,
  requestId: string,
) {
  const owner =
    db.doc("configuration/owner");

  const rate =
    db.doc("configuration/seraaaRate");

  return db.runTransaction(async (tx) => {
    const ownerSnapshot =
      await tx.get(owner);

    const rateSnapshot =
      await tx.get(rate);

    if (ownerSnapshot.get("uid") !== uid) {
      return "denied" as const;
    }

    const data =
      rateSnapshot.data() ?? {};

    const now = Date.now();

    const recent: number[] =
      Array.isArray(data.recent)
        ? data.recent.filter(
            (value: unknown) =>
              typeof value === "number" &&
              value > now - 60_000,
          )
        : [];

    if (
      typeof data.busyUntil === "number" &&
      data.busyUntil > now
    ) {
      return "busy" as const;
    }

    if (recent.length >= 10) {
      return "limited" as const;
    }

    tx.set(
      rate,
      {
        recent: [...recent, now],
        lock: requestId,
        busyUntil: now + 40_000,
      },
      { merge: true },
    );

    return "granted" as const;
  });
}

async function release(
  db: Firestore,
  requestId: string,
) {
  const rate =
    db.doc("configuration/seraaaRate");

  await db.runTransaction(async (tx) => {
    const snapshot = await tx.get(rate);

    if (snapshot.get("lock") === requestId) {
      tx.update(rate, {
        lock: "",
        busyUntil: 0,
      });
    }
  });
}

class ProviderError extends Error {
  constructor(public status: number) {
    super("AI provider unavailable");
    this.name = "ProviderError";
  }
}

function parseAnswer(text: string): Answer {
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");

  let parsed: unknown;

  try {
    parsed = JSON.parse(cleaned);
  } catch {
    throw new ProviderError(502);
  }

  if (!valid(parsed)) {
    throw new ProviderError(502);
  }

  return {
    mood: parsed.mood,
    reply: parsed.reply.trim(),
  };
}

async function generate(
  model: string,
  key: string,
  input: ChatRequest,
  signal: AbortSignal,
): Promise<Answer> {
  const structured = model === PRIMARY || model === FALLBACK;

  const contents = [
    ...input.history.map((item) => ({
      role:
        item.role === "assistant"
          ? "model"
          : "user",
      parts: [
        { text: item.content },
      ],
    })),
    {
      role: "user",
      parts: [
        {
          text:
            "Application screen: " +
            input.appContext.currentPage +
            "\nCurrent UTC time: " +
            input.appContext.currentTime +
            "\nUser message:\n" +
            input.message,
        },
      ],
    },
  ];

  const body = {
    systemInstruction: {
      parts: [
        { text: personality },
      ],
    },
    contents,
    generationConfig: {
      temperature: 0.7,
      maxOutputTokens: structured
        ? 2048
        : 1536,
      ...(structured
        ? {
            responseMimeType: "application/json",
            responseJsonSchema: responseSchema,
          }
        : {}),
    },
  };

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": key,
      },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.any([
        signal,
        AbortSignal.timeout(13_000),
      ]),
    },
  );

  if (!response.ok) {
    throw new ProviderError(response.status);
  }

  const result = await response.json();

  const candidate = result?.candidates?.[0];

  if (
    candidate?.finishReason === "SAFETY" ||
    result?.promptFeedback?.blockReason
  ) {
    throw new ProviderError(422);
  }

  const parts = candidate?.content?.parts;

  if (!Array.isArray(parts)) {
    throw new ProviderError(502);
  }

  const text = parts
    .filter(
      (part) =>
        !part.thought &&
        typeof part.text === "string",
    )
    .map((part) => part.text)
    .join("");

  if (!text || text.length > 6000) {
    throw new ProviderError(502);
  }

  return parseAnswer(text);
}

export async function POST(request: Request) {
  const apiKey =
    process.env.GEMINI_API_KEY;

  const uid =
    process.env.NEXT_PUBLIC_FIREBASE_OWNER_UID?.trim();

  const primary =
    process.env.SERAAA_PRIMARY_MODEL ?? PRIMARY;

  // Accept deployments still configured with the former Gemma fallback.
  const configured = process.env.SERAAA_FALLBACK_MODEL;
  const fallback = configured === "gemma-4-31b-it" ? FALLBACK : configured ?? FALLBACK;

  if (
    !apiKey ||
    !uid ||
    primary !== PRIMARY ||
    fallback !== FALLBACK
  ) {
    return failure(
      "My cloud connection isn't configured yet. Local commands still work.",
      503,
    );
  }

  const contentType =
    request.headers.get("content-type") ?? "";

  if (!contentType.includes("application/json")) {
    return failure("Send a JSON request.", 415);
  }

  const length = Number(
    request.headers.get("content-length") ?? 0,
  );

  if (length > 32_000) {
    return failure(
      "That message is too long.",
      413,
    );
  }

  const authorization =
    request.headers.get("authorization") ?? "";

  if (
    !authorization.startsWith("Bearer ") ||
    authorization.length > 9000
  ) {
    return failure(
      "Please sign in again.",
      401,
    );
  }

  let service: ReturnType<typeof services>;

  try {
    service = services();
  } catch {
    return failure(
      "My server configuration needs attention.",
      503,
    );
  }

  try {
    const token = authorization.slice(7);

    const identity =
      await service.auth.verifyIdToken(token);

    if (identity.uid !== uid) {
      return failure("Access denied.", 403);
    }
  } catch {
    return failure(
      "Please sign in again.",
      401,
    );
  }

  let input: ChatRequest | null;

  try {
    const text = await request.text();

    if (Buffer.byteLength(text) > 32_000) {
      return failure(
        "That message is too long.",
        413,
      );
    }

    input = parseRequest(JSON.parse(text));
  } catch {
    return failure("Invalid request.", 400);
  }

  if (!input) {
    return failure(
      "Please shorten your message.",
      400,
    );
  }

  const requestId = randomUUID();

  let granted = false;

  try {
    const result = await acquire(
      service.db,
      uid,
      requestId,
    );

    if (result === "denied") {
      return failure("Access denied.", 403);
    }

    if (result === "busy") {
      return failure(
        "I'm already processing another request, Chief.",
        409,
      );
    }

    if (result === "limited") {
      return failure(
        "Let's give the AI connection a minute. Local commands still work.",
        429,
      );
    }

    granted = true;

    let lastStatus = 503;
    let attempted = false;

    for (const model of [primary, fallback]) {
      if (request.signal.aborted) {
        return failure(
          "Request cancelled.",
          408,
        );
      }

      if (
        (providerCooldown.get(model) ?? 0) >
        Date.now()
      ) {
        continue;
      }

      attempted = true;
      const started = Date.now();
      try {
        const answer = await generate(
          model,
          apiKey,
          input,
          request.signal,
        );

        return respond(answer);
      } catch (error) {
        const status =
          error instanceof ProviderError
            ? error.status
            : error instanceof Error && error.name === "TimeoutError"
              ? 408
              : 503;

        if (request.signal.aborted) return failure("Request cancelled.", 408);
        console.warn("[Seraaa] Provider failed", {
          model, status, elapsedMs: Date.now() - started,
          reason: error instanceof Error ? error.name : "unknown",
        });
        lastStatus = status;

        if (status === 422) {
          return failure(
            "I couldn't provide a response to that request.",
            422,
          );
        }

        if (
          status === 401 ||
          status === 403
        ) {
          return failure(
            "My AI authorization needs attention.",
            503,
          );
        }

        const recoverable =
          status === 429 ||
          status === 400 ||
          status === 404 ||
          status === 408 ||
          status >= 500;

        if (!recoverable) break;

        providerCooldown.set(
          model,
          Date.now() +
            (status === 429
              ? 60_000
              : 15_000),
        );
      }
    }

    if (!attempted) return failure("Both AI models are cooling down. Try again in a minute.", 503);
    if (lastStatus === 408) return failure("The AI took too long to respond. Please try again.", 504);
    if (lastStatus === 502) return failure("I couldn't read the AI response. Please try again.", 502);
    return failure(
      lastStatus === 429
        ? "My AI quota needs a breather, Boss. Local commands are still available."
        : "My AI connection is temporarily unavailable. Local commands still work.",
      lastStatus === 429 ? 429 : 503,
    );
  } catch {
    return failure(
      "My server connection appears to be taking an unauthorized break.",
      503,
    );
  } finally {
    if (granted) {
      await release(
        service.db,
        requestId,
      ).catch(() => undefined);
    }
  }
}
