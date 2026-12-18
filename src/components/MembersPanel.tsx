"use client";
import { useEffect, useRef, useState } from "react";
import { sendPasswordResetEmail } from "firebase/auth";
import { getClientAuth } from "@/lib/firebase";

type Member = {
  uid: string;
  name: string;
  email: string;
  active: boolean;
  kitty?: boolean;
};
const button =
  "min-h-11 rounded-xl px-3 text-sm border border-emerald-400/25 bg-emerald-400/5 hover:bg-emerald-400/15 disabled:opacity-50";
const input =
  "w-full min-w-0 rounded-xl border border-emerald-400/25 bg-[#04110c] p-3 text-base";
async function api(data: object) {
  const token = await getClientAuth().currentUser?.getIdToken();
  if (!token) throw Error("Sign in again.");
  const res = await fetch("/api/members", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(data),
  });
  const result = await res.json();
  if (!res.ok) throw Error(result.error || "Request failed.");
  return result;
}
export default function MembersPanel({ close }: { close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [rows, set] = useState<Member[]>([]),
    [message, show] = useState(""),
    [busy, wait] = useState(true);
  const [edit, select] = useState<Member | null>(null);
  async function run(
    action: string,
    m?: Member,
    name?: string,
    email?: string,
  ) {
    wait(true);
    show("");
    try {
      let notice = "";
      if (action === "reset" && m) {
        await sendPasswordResetEmail(getClientAuth(), m.email);
        show("Password reset requested for " + m.email);
        return;
      } else if (action !== "list") {
        await api({
          action,
          uid: m?.uid,
          name,
          email,
          kitty: action === "theme" ? !m?.kitty : undefined,
        });
        select(null);
        if (action === "create" && email) {
          ref.current?.querySelector("form")?.reset();
          try {
            await sendPasswordResetEmail(getClientAuth(), email);
            notice =
              "Account created. Ask them to open the password reset email to choose a password.";
          } catch {
            notice =
              "Account created. Email failed. Use Reset password to retry.";
          }
        } else notice = "Account updated.";
      }
      set((await api({ action: "list" })).members);
      show(notice);
    } catch (e) {
      show(e instanceof Error ? e.message : "Check your connection.");
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    void run("list");
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label="Account management"
      onCancel={close}
      className="m-auto max-h-[88dvh] w-[min(94vw,36rem)] overflow-y-auto rounded-2xl border border-emerald-500/25 bg-[#091914] p-5 text-emerald-50 [overflow-wrap:anywhere] backdrop:bg-black/70"
    >
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="metric-label">Owner controls</p>
          <h2 className="text-2xl font-semibold">Accounts</h2>
        </div>
        <button className={button} onClick={close}>
          Close
        </button>
      </div>
      <p className="my-4 break-all text-sm text-emerald-100/70">
        Owner · {getClientAuth().currentUser?.email}
      </p>
      <button
        className={button + " mb-4"}
        disabled={busy}
        onClick={() => {
          const email = getClientAuth().currentUser?.email;
          if (email)
            void run("reset", { email, name: "Owner", uid: "", active: true });
        }}
      >
        Email me a password setup link
      </button>
      <fieldset disabled={busy} className="grid min-w-0 grid-cols-1 gap-4">
        <form
          key={edit?.uid || "new"}
          className="grid min-w-0 grid-cols-1 gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            void run(
              edit ? "rename" : "create",
              edit ?? undefined,
              String(data.get("name")).trim(),
              String(data.get("email")).trim(),
            );
          }}
        >
          <label>
            Name
            <input
              className={input}
              required
              name="name"
              maxLength={64}
              defaultValue={edit?.name}
            />
          </label>
          {!edit && (
            <label>
              Email address
              <input
                type="email"
                className={input}
                name="email"
                required
                autoComplete="off"
              />
            </label>
          )}
          <button className="min-h-11 rounded-xl bg-[#89f7be] px-3 py-2 text-sm font-semibold text-[#072519] sm:text-base">
            {edit ? "Save name" : "Create account & send setup email"}
          </button>
          {edit && (
            <button
              className={button}
              type="button"
              onClick={() => select(null)}
            >
              Cancel
            </button>
          )}
        </form>
        <p role="status" className="min-w-0 text-sm text-emerald-100">
          {busy
            ? "Updating…"
            : message || "Each member has a separate private workspace."}
        </p>
        <div className="flex items-center justify-between">
          <strong>Members · {rows.length}</strong>
          <button className={button} onClick={() => void run("list")}>
            Refresh
          </button>
        </div>
        {rows.map((m) => (
          <section
            key={m.uid}
            className="min-w-0 rounded-2xl border border-emerald-500/25 bg-black/15 p-3"
          >
            <div className="flex justify-between gap-3">
              <strong className="break-all">{m.name}</strong>
              <span
                className={
                  m.active
                    ? "shrink-0 text-emerald-300"
                    : "shrink-0 text-amber-300"
                }
              >
                {m.active ? "Active" : "Suspended"}
              </span>
            </div>
            <p className="mb-3 break-all text-sm text-emerald-100/70">
              {m.email}
            </p>
            <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
              <button
                type="button"
                disabled={busy}
                className={
                  button +
                  " col-span-2 aria-pressed:bg-pink-100 aria-pressed:text-pink-950"
                }
                aria-pressed={m.kitty}
                aria-label={"Hello Kitty theme for " + m.name}
                onClick={() => void run("theme", m)}
              >
                Hello Kitty {m.kitty ? "on" : "off"}
              </button>
              <button
                className={button}
                onClick={() => {
                  select(m);
                  ref.current?.scrollTo(0, 0);
                }}
              >
                Rename
              </button>
              <button
                className={button}
                disabled={!m.active}
                onClick={() => void run("reset", m)}
              >
                Reset password
              </button>
              <button
                className={button}
                onClick={() => {
                  if (!m.active || confirm("Suspend " + m.email + "?"))
                    void run(m.active ? "suspend" : "activate", m);
                }}
              >
                {m.active ? "Suspend" : "Reactivate"}
              </button>
              <button
                className={button + " text-red-300"}
                onClick={() => {
                  if (
                    confirm(
                      "Delete the login for " +
                        m.email +
                        "? Their data will remain in Firestore. A new account cannot recover it automatically.",
                    )
                  )
                    void run("delete", m);
                }}
              >
                Delete
              </button>
            </div>
          </section>
        ))}
      </fieldset>
    </dialog>
  );
}
