import { randomBytes } from "node:crypto";
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { Firestore } from "@google-cloud/firestore";

function services() {
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  const key = JSON.parse(
    process.env.MEMBER_SERVICE_ACCOUNT ||
      process.env.SHORTCUT_SERVICE_ACCOUNT ||
      "{}",
  );
  if (
    !projectId ||
    key.project_id !== projectId ||
    !key.private_key ||
    !key.client_email
  )
    throw Error();
  const app =
    getApps().find((a) => a.name === "members") ??
    initializeApp({ projectId, credential: cert(key) }, "members");
  return {
    auth: getAuth(app),
    db: new Firestore({
      projectId,
      credentials: {
        client_email: key.client_email,
        private_key: key.private_key,
      },
      preferRest: true,
    }),
  };
}
let cached: ReturnType<typeof services> | undefined;
function reply(body: object, status = 200) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}
function fail(error: string, status = 400) {
  return reply({ error }, status);
}
export async function POST(req: Request) {
  const bearer = req.headers
    .get("authorization")
    ?.match(/^Bearer (\S{1,9000})$/)?.[1];
  if (!bearer) return fail("Sign in again.", 401);
  const owner = process.env.NEXT_PUBLIC_FIREBASE_OWNER_UID?.trim();
  try {
    cached ??= services();
  } catch {
    return fail("Configure the server’s Firebase Admin service account.", 503);
  }
  const { auth, db } = cached;
  try {
    const user = await auth.verifyIdToken(bearer, true);
    if (!owner || user.uid !== owner)
      return fail("Owner access required.", 403);
  } catch {
    return fail(
      "Could not verify your session. Sign in again or check Firebase Authentication permissions.",
      401,
    );
  }
  try {
    if ((await db.doc("configuration/owner").get()).get("uid") !== owner)
      return fail("Owner configuration mismatch.", 403);
    const data = await req.json().catch(() => null);
    if (!data || typeof data !== "object") return fail("Invalid request.");
    const { action, uid } = data;
    const members = db.collection("workspaceMembers");
    if (action === "list") {
      const snap = await members.get();
      return reply({
        members: snap.docs
          .filter((d) => d.id !== owner)
          .map((d) => ({
            uid: d.id,
            name: d.get("name"),
            email: d.get("email"),
            active: d.get("active"),
            kitty: d.get("kitty") === true,
          })),
      });
    }
    const name = typeof data.name === "string" ? data.name.trim() : "";
    if (action === "create" || action === "rename") {
      if (!name || name.length > 64)
        return fail("Enter a name up to 64 characters.");
    }
    if (action === "create") {
      const email =
        typeof data.email === "string" ? data.email.trim().toLowerCase() : "";
      if (!email || email.length > 254) return fail("Check the email address.");
      // The member sets their password through Firebase's single-use email flow.
      const created = await auth.createUser({
        email,
        displayName: name,
        password: randomBytes(36).toString("base64url") + "aA9!",
      });
      try {
        await members
          .doc(created.uid)
          .create({ name, email: created.email, active: true, validFrom: 0 });
      } catch {
        // Leave the unapproved account inaccessible. Never delete a user after an ambiguous write.
        return fail(
          "Account created but approval could not be confirmed. Check the member list and Firebase Authentication.",
          503,
        );
      }
      return reply({ ok: true });
    }
    if (typeof uid !== "string" || !/^[-\w]{1,128}$/.test(uid) || uid === owner)
      return fail("Invalid member.", 403);
    const ref = members.doc(uid),
      record = await ref.get();
    if (!record.exists) return fail("Managed member not found.", 404);
    if (action === "theme" && typeof data.kitty === "boolean") {
      await ref.update(
        { kitty: data.kitty },
        { lastUpdateTime: record.updateTime! },
      );
    } else if (action === "rename") {
      await auth.updateUser(uid, { displayName: name });
      await ref.update({ name });
    } else if (action === "suspend" || action === "delete") {
      await ref.update({
        active: false,
        validFrom: Math.floor(Date.now() / 1000) + 1,
      });
      try {
        await auth.updateUser(uid, { disabled: true });
        await auth.revokeRefreshTokens(uid);
        if (action === "delete") await auth.deleteUser(uid);
      } catch (e) {
        if (
          action !== "delete" ||
          (e as { code?: string }).code !== "auth/user-not-found"
        )
          throw e;
      }
      if (action === "delete") await ref.delete();
    } else if (action === "activate") {
      const current = await auth.getUser(uid);
      if (current.email !== record.get("email"))
        return fail("Member email has changed. Check Firebase Authentication.");
      await auth.updateUser(uid, { disabled: false });
      await ref.update(
        { active: true, validFrom: Math.floor(Date.now() / 1000) },
        { lastUpdateTime: record.updateTime! },
      );
    } else return fail("Unknown action.");
    return reply({ ok: true });
  } catch (e) {
    const code = (e as { code?: string }).code;
    if (code === "auth/email-already-exists")
      return fail(
        "This email already has an account. Existing accounts cannot be claimed.",
        409,
      );
    if (code === "auth/invalid-email") return fail("Check the email address.");
    return fail(
      "Could not complete the change. Refresh the list and check server permissions.",
      503,
    );
  }
}
