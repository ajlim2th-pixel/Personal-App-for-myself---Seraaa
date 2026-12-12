"use client";

import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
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
  getOwnerUid,
} from "@/lib/firebase";

type Session =
  | { status: "loading" }
  | { status: "signed-out" }
  | { status: "owner"; user: User }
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
    case "auth/popup-closed-by-user":
    case "auth/cancelled-popup-request":
      return "Google sign-in was closed. You can try again.";
    case "auth/popup-blocked":
      return "Allow the Google sign-in popup or use email and password.";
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
  const inFlight = useRef(false);

  useEffect(() => {
    let unsubscribe: (() => void) | undefined;
    let active = true;

    try {
      const owner = getOwnerUid();
      const auth = getClientAuth();

      unsubscribe = onAuthStateChanged(auth, (user) => {
        if (!active) return;

        if (!user) {
          setSession({ status: "signed-out" });
          return;
        }

        if (user.uid !== owner) {
          setSession({ status: "signed-out" });
          setPassword("");
          setMessage("This account does not have access to this command center.");
          void signOut(auth).catch(() => {
            if (active) {
              setMessage("Access denied. Reload this page to retry sign-out.");
            }
          });
          return;
        }

        try {
          getOwnerFirestore();
          setMessage("");
          setPassword("");
          setSession({ status: "owner", user });
        } catch {
          setSession({
            status: "error",
            message: "The database could not start. Check your Firebase configuration.",
          });
        }
      }, (error) => {
        if (active) {
          setSession({ status: "error", message: explainAuthError(error) });
        }
      });
    } catch (error) {
      setSession({
        status: "error",
        message: error instanceof Error ? error.message : "Firebase setup is incomplete.",
      });
    }

    return () => {
      active = false;
      unsubscribe?.();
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
    void runAuth(() =>
      signInWithEmailAndPassword(getClientAuth(), email.trim(), password),
    );
  }

  function submitGoogle() {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    void runAuth(() => signInWithPopup(getClientAuth(), provider));
  }

  if (session.status === "owner") {
    return (
      <>
        <div className="relative z-10 mx-auto flex max-w-[1120px] items-center justify-end gap-3 px-4 pt-3 text-xs text-emerald-100/80">
          <span className="truncate">{session.user.email ?? "Owner account"}</span>
          <button
            type="button"
            disabled={busy}
            onClick={() => void runAuth(() => signOut(getClientAuth()))}
            className="shrink-0 rounded-lg border border-emerald-400/25 bg-[#091914] px-3 py-2 hover:border-emerald-300/60 disabled:opacity-50"
          >
            Sign out
          </button>
        </div>
        {message && (
          <p role="alert" className="relative z-10 px-4 text-center text-sm text-amber-200">
            {message}
          </p>
        )}
        {children}
      </>
    );
  }

  return (
    <main className="relative z-10 grid min-h-svh place-items-center px-5 py-12">
      <section aria-labelledby="login-heading" className="glass-card w-full max-w-md">
        <div>
          <p className="metric-label">Command Center</p>
          <h1 id="login-heading" className="mt-3 text-4xl font-semibold tracking-tight">
            {session.status === "signed-out" ? "Owner sign-in" : "Your workspace"}
          </h1>
        </div>

        {session.status === "loading" && (
          <p role="status" className="text-sm text-emerald-100/75">
            Checking your session…
          </p>
        )}

        {session.status === "error" && (
          <p role="alert" className="text-sm text-amber-200">{session.message}</p>
        )}

        {session.status === "signed-out" && (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={submitGoogle}
              className="rounded-xl border border-emerald-300/30 bg-emerald-300/10 px-4 py-3 font-semibold hover:bg-emerald-300/20 disabled:opacity-50"
            >
              Continue with Google
            </button>

            <form onSubmit={submitEmail} className="grid gap-4 border-t border-emerald-300/15 pt-5">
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

              <button
                type="submit"
                disabled={busy}
                className="rounded-xl bg-[#89f7be] px-4 py-3 font-semibold text-[#072519] hover:bg-emerald-200 disabled:opacity-50"
              >
                {busy ? "Please wait…" : "Sign in with email"}
              </button>
            </form>

            {message && <p role="alert" className="text-sm text-amber-200">{message}</p>}
          </>
        )}
      </section>
    </main>
  );
}