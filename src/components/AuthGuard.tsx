"use client";
import Image from "next/image";
import { LogOut, UsersRound } from "lucide-react";
import { loadDrafts } from "@/lib/noteDrafts";
import { KittyAccount } from "./KittyTheme";

import {
  sendPasswordResetEmail,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  setPersistence,
  browserSessionPersistence,
  browserLocalPersistence,
  signOut,
  type User,
} from "firebase/auth";
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  getClientAuth,
  getOwnerFirestore,
  configuredOwner,
} from "@/lib/firebase";

import { doc, onSnapshot } from "firebase/firestore";
import MembersPanel from "./MembersPanel";

function Wordmark() {
  return (
    <span className="app-wordmark">
      <Image
        src="/icons/command-center.svg"
        alt=""
        width={36}
        height={36}
        unoptimized
      />
      Command Center
    </span>
  );
}

type Session =
  | { status: "loading" }
  | { status: "signed-out" }
  | { status: "ready"; user: User; kitty: boolean }
  | { status: "error"; message: string };

function explainAuthError(error: unknown): string {
  const code =
    typeof error === "object" && error !== null && "code" in error
      ? String(error.code)
      : "";

  switch (code) {
    case "auth/invalid-email":
      return "Enter a valid email address.";
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
      return "Check your email address and password.";
    case "auth/unauthorized-domain":
      return "Add this hostname to Authorized domains in Firebase Authentication.";
    case "auth/operation-not-allowed":
      return "Enable this sign-in provider in Firebase Authentication.";
    case "auth/network-request-failed":
      return "Connect to the internet and try signing in again.";
    case "auth/too-many-requests":
      return "Firebase has temporarily limited sign-in attempts. Try again later.";
    case "auth/account-exists-with-different-credential":
      return "Use the sign-in method already connected to this email address.";
    default:
      return code
        ? `Firebase could not complete the request (${code}).`
        : "The request could not be completed. Please try again.";
  }
}

const inputClass =
  "w-full rounded-xl border border-emerald-400/25 bg-[#04110c] px-4 py-3 " +
  "text-emerald-50 outline-none focus:border-emerald-300 focus:ring-2 " +
  "focus:ring-emerald-300/20";

export default function AuthGuard({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session>({ status: "loading" });
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [waiting, wait] = useState("");
  const [offline, disconnect] = useState(false);
  useEffect(() => {
    if (session.status !== "loading" || !waiting || !offline) return;
    const retry = () => location.reload();
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, [session.status, waiting, offline]);
  useEffect(() => {
    const update = () => disconnect(!navigator.onLine);
    update();
    window.addEventListener("offline", update);
    window.addEventListener("online", update);
    return () => {
      window.removeEventListener("offline", update);
      window.removeEventListener("online", update);
    };
  }, []);
  const [shared, share] = useState(false);
  const [accounts, manage] = useState(false);
  const inFlight = useRef(false);

  useEffect(() => {
    let stopMember: (() => void) | undefined;
    let stopAuth: (() => void) | undefined;
    let version = 0,
      previous = "";
    try {
      const owner = configuredOwner(),
        auth = getClientAuth();
      stopAuth = onAuthStateChanged(
        auth,
        (user) => {
          const current = ++version;
          stopMember?.();
          manage(false);
          setPassword("");
          if (previous && user && previous !== user.uid) {
            location.reload();
            return;
          }
          if (!user) {
            setSession({ status: "signed-out" });
            return;
          }
          previous = user.uid;
          wait(user.uid);
          setSession({ status: "loading" });
          const reject = () => {
            if (version !== current) return;
            stopMember?.();
            setSession({ status: "signed-out" });
            setMessage(
              "Access unavailable. Check your connection or ask the owner to confirm your membership.",
            );
            void signOut(auth).catch(() =>
              setMessage("Sign out failed. Reload and try again."),
            );
          };
          const ready = (kitty = false) => {
            if (current === version) {
              setMessage("");
              setSession({ status: "ready", user, kitty });
            }
          };
          try {
            const db = getOwnerFirestore();
            if (user.uid === owner) {
              ready();
              return;
            }
            void user
              .getIdTokenResult()
              .then((token) => {
                if (current !== version) return;
                if (token.signInProvider !== "password") {
                  reject();
                  return;
                }
                stopMember = onSnapshot(
                  doc(db, "workspaceMembers", user.uid),
                  { includeMetadataChanges: true },
                  (snap) => {
                    const m = snap.data();
                    const approved =
                      m?.active === true &&
                      m.email === token.claims.email &&
                      Number(token.claims.auth_time) >= m.validFrom;
                    if (snap.metadata.fromCache) {
                      // A personal device may reopen an existing, unexpired
                      // session offline. Never trust a pending local edit.
                      if (
                        !navigator.onLine &&
                        !snap.metadata.hasPendingWrites &&
                        sessionStorage.getItem("shared") !== "yes" &&
                        Date.parse(token.expirationTime) > Date.now() &&
                        approved
                      )
                        ready(m.kitty === true);
                      return;
                    }
                    if (approved) ready(m.kitty === true);
                    else reject();
                  },
                  reject,
                );
              })
              .catch((error) => {
                if (current !== version) return;
                if (
                  error?.code === "auth/network-request-failed" &&
                  navigator.onLine
                ) {
                  setSession({
                    status: "error",
                    message: "Reconnect and reload to verify your session.",
                  });
                } else if (navigator.onLine) reject();
              });
          } catch {
            reject();
          }
        },
        (e) => setSession({ status: "error", message: explainAuthError(e) }),
      );
    } catch (e) {
      setSession({
        status: "error",
        message: e instanceof Error ? e.message : "Firebase unavailable.",
      });
    }
    return () => {
      version++;
      stopMember?.();
      stopAuth?.();
    };
  }, []);
  async function runAuth(action: () => Promise<unknown>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setMessage("");

    try {
      await action();
    } catch (error) {
      setMessage(explainAuthError(error));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  function submitEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void runAuth(async () => {
      const auth = getClientAuth();
      sessionStorage.setItem("shared", shared ? "yes" : "no");
      await setPersistence(
        auth,
        shared ? browserSessionPersistence : browserLocalPersistence,
      );
      await signInWithEmailAndPassword(auth, email.trim(), password);
    });
  }

  if (session.status === "ready") {
    return (
      <KittyAccount.Provider value={session.kitty}>
        {accounts && session.user.uid === configuredOwner() && (
          <MembersPanel close={() => manage(false)} />
        )}
        <div className="account-bar">
          <Wordmark />
          <span className="account-identity truncate">
            {session.user.displayName || session.user.email}
          </span>
          {session.user.uid === configuredOwner() && (
            <button
              aria-label="Accounts"
              title="Accounts"
              onClick={() => manage(true)}
            >
              <UsersRound size={17} aria-hidden /> <span>Accounts</span>
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void runAuth(async () => {
                const uid = session.user.uid;
                const prefix = "emerald.notes.1:" + uid + ":";
                let dirty = false;
                try {
                  dirty =
                    !!sessionStorage.getItem("scratch:" + uid) ||
                    [localStorage, sessionStorage].some((s) =>
                      Object.keys(s).some((k) => k.startsWith(prefix)),
                    );
                  if (!dirty && sessionStorage.getItem("shared") !== "yes")
                    dirty = (await loadDrafts(prefix)).length > 0;
                } catch {
                  dirty = true;
                }
                if (
                  dirty &&
                  !confirm(
                    "There are unsynced notes. Return to Notes to sync or download them before leaving. Sign out anyway?",
                  )
                )
                  return;
                if (getClientAuth().currentUser?.uid !== uid) return;
                await signOut(getClientAuth());
                location.reload();
              })
            }
            aria-label="Sign out"
            title="Sign out"
          >
            <LogOut size={17} aria-hidden /> <span>Sign out</span>
          </button>
        </div>
        {message && (
          <p
            role="alert"
            className="relative z-10 px-4 text-center text-sm text-amber-200"
          >
            {message}
          </p>
        )}
        <div key={session.user.uid}>{children}</div>
      </KittyAccount.Provider>
    );
  }

  return (
    <main className="relative z-10 grid min-h-svh place-items-center px-5 py-12">
      <section
        aria-labelledby="login-heading"
        className="glass-card login-card w-full max-w-md"
      >
        <div>
          <Wordmark />
          <h1
            id="login-heading"
            className="mt-6 text-4xl font-semibold tracking-tight"
          >
            {session.status === "signed-out" ? "Sign in" : "Your workspace"}
          </h1>
        </div>

        {session.status === "loading" && (
          <p role="status" className="text-sm text-emerald-100/75">
            {offline && waiting ? (
              <>
                <span>
                  Connect to verify membership. Private pages stay locked. Type
                  in this tab and import through Notes → New paper & import
                  after verification.
                </span>
                <textarea
                  className="w-full text-base"
                  aria-label="Offline scratchpad"
                  rows={7}
                  defaultValue={
                    sessionStorage.getItem("scratch:" + waiting) || ""
                  }
                  onChange={(e) =>
                    sessionStorage.setItem("scratch:" + waiting, e.target.value)
                  }
                />
                <button onClick={() => location.reload()}>Retry</button>
              </>
            ) : (
              "Checking your session…"
            )}
          </p>
        )}

        {session.status === "error" && (
          <p role="alert" className="text-sm text-amber-200">
            {session.message}
          </p>
        )}

        {session.status === "signed-out" && (
          <>
            <form
              onSubmit={submitEmail}
              className="grid gap-4 border-t border-emerald-300/15 pt-5"
            >
              <label className="grid gap-2 text-sm">
                Email address
                <input
                  className={inputClass}
                  type="email"
                  name="email"
                  autoComplete="username"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </label>

              <label className="grid gap-2 text-sm">
                Password
                <input
                  className={inputClass}
                  type="password"
                  name="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
              </label>

              <label className="shared-device">
                <input
                  type="checkbox"
                  checked={shared}
                  onChange={(e) => share(e.target.checked)}
                />
                <span>
                  <strong>Shared device</strong>
                  Keep data in memory for this session. Sync drafts before closing this tab.
                </span>
              </label>

              <button
                type="submit"
                disabled={busy}
                className="rounded-xl bg-[#89f7be] px-4 py-3 font-semibold text-[#072519] hover:bg-emerald-200 disabled:opacity-50"
              >
                {busy ? "Please wait…" : "Sign in with email"}
              </button>
              <button
                type="button"
                disabled={busy}
                className="min-h-11 text-sm text-emerald-200"
                onClick={() => {
                  if (!email.trim()) {
                    setMessage("Enter your email above first.");
                    return;
                  }
                  void runAuth(async () => {
                    await sendPasswordResetEmail(getClientAuth(), email.trim());
                    setMessage(
                      "If your account exists, check your email to set a password.",
                    );
                  });
                }}
              >
                Forgot or need to set a password?
              </button>
            </form>

            {message && (
              <p role="alert" className="text-sm text-amber-200">
                {message}
              </p>
            )}
          </>
        )}
      </section>
    </main>
  );
}
