import { timingSafeEqual } from "node:crypto";

import {
  FieldValue,
  Firestore,
} from "@google-cloud/firestore";

import { schoolDate } from "@/data/schedule";

const wallets = new Map([
  ["GoTyme Bank", "gotyme"],
  ["GCash", "gcash"],
  ["Cash", "cash"],
  ["SPayLater", "spaylaterPayable"],
]);

const maxCents = 99_999_999_999_999;

let database: Firestore | undefined;

function reply(message: string, status = 200) {
  return Response.json(
    {
      ok: status === 200,
      message,
    },
    {
      status,
      headers: {
        "Cache-Control": "no-store",
      },
    },
  );
}

function getDatabase() {
  if (database) return database;

  const projectId =
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;

  const json =
    process.env.SHORTCUT_SERVICE_ACCOUNT;

  if (!projectId || !json) {
    throw new Error("Missing configuration");
  }

  const key = JSON.parse(json);

  if (
    key.project_id !== projectId ||
    !key.client_email ||
    !key.private_key
  ) {
    throw new Error("Invalid service account");
  }

  database = new Firestore({
    projectId,

    credentials: {
      client_email: key.client_email,
      private_key: key.private_key,
    },

    preferRest: true,
  });

  return database;
}

export async function POST(request: Request) {
  const secret = process.env.SHORTCUT_TOKEN;

  const uid =
    process.env.NEXT_PUBLIC_FIREBASE_OWNER_UID?.trim();

  if (
    !secret ||
    !/^[a-f0-9]{64}$/.test(secret) ||
    !uid ||
    uid.includes("/")
  ) {
    return reply(
      "Shortcut setup is incomplete.",
      503,
    );
  }

  const supplied = Buffer.from(
    request.headers.get("authorization") ?? "",
  );

  const expected = Buffer.from(
    `Bearer ${secret}`,
  );

  if (
    supplied.length !== expected.length ||
    !timingSafeEqual(supplied, expected)
  ) {
    return reply(
      "Check the shortcut token.",
      401,
    );
  }

  const body = await request.json().catch(
    () => null,
  );

  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body)
  ) {
    return reply(
      "Send a JSON expense.",
      400,
    );
  }

  const {
    amount,
    wallet,
    requestId,
  } = body;

  const category =
    typeof body.category === "string"
      ? body.category.trim()
      : "";

  const note =
    typeof body.note === "string"
      ? body.note.trim()
      : "";

  const field = wallets.get(wallet);

  if (
    !field ||
    !category ||
    category.length > 50 ||
    note.length > 240
  ) {
    return reply(
      "Check the wallet, category and note.",
      400,
    );
  }

  if (
    typeof requestId !== "string" ||
    !/^[A-Za-z0-9_-]{16,80}$/.test(requestId)
  ) {
    return reply(
      "Invalid request ID.",
      400,
    );
  }

  const text =
    typeof amount === "string" ||
    typeof amount === "number"
      ? String(amount).trim()
      : "";

  const parts =
    /^(\d{1,12})(?:\.(\d{1,2}))?$/.exec(text);

  if (!parts) {
    return reply(
      "Enter pesos like 85 or 85.50.",
      400,
    );
  }

  const cents =
    Number(parts[1]) * 100 +
    Number((parts[2] ?? "").padEnd(2, "0"));

  if (cents < 1 || cents > maxCents) {
    return reply(
      "Invalid amount.",
      400,
    );
  }

  const now = new Date();

  const date = schoolDate(now.getTime());

  const formatted = new Intl.NumberFormat(
    "en-PH",
    {
      style: "currency",
      currency: "PHP",
    },
  ).format(cents / 100);

  try {
    const db = getDatabase();

    const user = db.collection("users").doc(uid);

    const totals = user
      .collection("accounts")
      .doc("walletBalances");

    const entry = user
      .collection("expenses")
      .doc(`iphone_${requestId}`);

    return await db.runTransaction(
      async (transaction) => {
        // Verify the configured Firestore owner.
        const owner = await transaction.get(
          db.doc("configuration/owner"),
        );

        if (owner.get("uid") !== uid) {
          return reply(
            "Owner configuration mismatch.",
            403,
          );
        }

        // Prevent duplicate submissions.
        const prior = await transaction.get(entry);

        if (prior.exists) {
          const saved = prior.data();

          if (
            saved?.kind !== "expense" ||
            saved.wallet !== field ||
            saved.cents !== cents ||
            saved.category !== category ||
            saved.note !== note
          ) {
            return reply(
              "This request ID belongs to a different expense.",
              409,
            );
          }

          return reply(
            `Already recorded: ${formatted} · ${wallet}. No second charge.`,
          );
        }

        // Read the current wallet balances.
        const snapshot = await transaction.get(
          totals,
        );

        const balances = snapshot.exists
          ? snapshot.data()!
          : {
              gotyme: 0,
              gcash: 0,
              cash: 0,
              spaylaterPayable: 0,
            };

        for (const key of wallets.values()) {
          const value = balances[key];

          if (
            !Number.isSafeInteger(value) ||
            value < 0 ||
            value > maxCents
          ) {
            return reply(
              "Check the saved wallet balances.",
              409,
            );
          }
        }

        // SPayLater purchases increase the payable.
        // Cash and bank purchases decrease the balance.
        const delta =
          field === "spaylaterPayable"
            ? cents
            : -cents;

        const next = balances[field] + delta;

        if (next < 0) {
          return reply(
            `Insufficient ${wallet} balance.`,
            409,
          );
        }

        if (next > maxCents) {
          return reply(
            "Balance limit exceeded.",
            409,
          );
        }

        if (snapshot.exists) {
          transaction.update(totals, {
            [field]: next,
          });
        } else {
          transaction.create(totals, {
            ...balances,
            [field]: next,
          });
        }

        // Save the transaction using the existing ledger format.
        transaction.create(entry, {
          kind: "expense",
          wallet: field,
          cents,
          category,
          note,
          date,

          sortKey:
            `${date}/${now.toISOString()}/${entry.id}`,

          createdAt:
            FieldValue.serverTimestamp(),
        });

        return reply(
          `Recorded ${formatted} · ${wallet} · ${category}`,
        );
      },
    );
  } catch (error) {
    console.error(
      "Shortcut transaction failed",
      error instanceof Error
        ? error.name
        : "Unknown",
    );

    return reply(
      "Save unconfirmed. Check recent transactions before re-entering.",
      503,
    );
  }
}