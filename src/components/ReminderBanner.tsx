"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRecords } from "@/hooks/useRecords";
import type { Plan } from "@/lib/budget";
import { getWorkspaceUid } from "@/lib/firebase";
import { clockLabel } from "@/data/schedule";
import { itemKey, itemTime, type Planner } from "@/hooks/usePlanner";

function read(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* Session state still works. */
  }
}

export default function ReminderBanner({
  planner,
  bell = false,
  onSelect,
}: {
  planner: Planner;
  bell?: boolean;
  onSelect?: (date: string) => void;
}) {
  const { rows, error: billError } = useRecords<Plan>("walletPlan");
  const bills = useMemo(
    () =>
      Object.entries(rows ?? {}).flatMap(([id, item]) => {
        const date =
          item.kind === "dates"
            ? item.spay
            : item.kind === "bill"
              ? item.next
              : "";
        if (!date) return [];
        return [
          {
            id,
            kind: "bill" as const,
            source: "walletPlan" as const,
            when: date + "T23:59",
            status: "",
            lead: 2880,
            title:
              item.kind === "bill"
                ? item.name + " payment"
                : "SPayLater payment",
          },
        ];
      }),
    [rows],
  );
  const upcoming = [
    ...planner.upcoming,
    ...bills.filter(
      (b) =>
        itemTime(b) >= planner.now && itemTime(b) <= planner.now + 48 * 3600000,
    ),
  ].sort((a, b) => itemTime(a) - itemTime(b));
  const preference = `command-center:${getWorkspaceUid()}:notifications`;
  const [quiet, quietHours] = useState(
    () => read(preference + ":quiet") === "true",
  );
  const [open, setOpen] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [available, setAvailable] = useState(false);
  const [asking, setAsking] = useState(false);
  const [message, setMessage] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const delivered = useRef(new Set<string>());

  useEffect(() => {
    const supported = window.isSecureContext && "Notification" in window;
    setAvailable(supported);
    const sync = () =>
      setEnabled(
        supported &&
          Notification.permission === "granted" &&
          read(preference) === "on",
      );
    sync();
    window.addEventListener("storage", sync);
    window.addEventListener("focus", sync);
    return () => {
      window.removeEventListener("storage", sync);
      window.removeEventListener("focus", sync);
    };
  }, [preference]);

  useEffect(() => {
    if (!open) return;
    function outside(event: PointerEvent) {
      if (event.target instanceof Node && !root.current?.contains(event.target))
        setOpen(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      }
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  async function toggle() {
    setMessage("");
    if (enabled) {
      write(preference, "off");
      setEnabled(false);
      return;
    }
    setAsking(true);
    try {
      const result = await Notification.requestPermission();
      if (result === "granted") {
        write(preference, "on");
        setEnabled(true);
      } else {
        setMessage(
          result === "denied"
            ? "Notifications are blocked in this site's browser settings."
            : "Permission was dismissed.",
        );
      }
    } catch {
      setMessage("Browser notifications are unavailable here.");
    } finally {
      setAsking(false);
    }
  }

  useEffect(() => {
    if (!enabled || !available || Notification.permission !== "granted") return;
    const hour = new Date(planner.now + 28800000).getUTCHours();
    if (
      (quiet && (hour >= 22 || hour < 7)) ||
      Number(read(preference + ":snooze")) > planner.now
    )
      return;
    let active = true;
    async function deliver() {
      for (const item of [...planner.agenda, ...bills]) {
        const due = itemTime(item);
        const lead = item.kind === "output" ? 2880 : item.lead;
        const start = due - lead * 60000;
        // The minute after the start allows an "At time" alert on the next clock tick.
        if (
          item.status === "Done" ||
          planner.now < start ||
          planner.now >= due + 60000
        )
          continue;
        const key = `${preference}:${item.kind === "bill" ? "wallet/" + item.id : itemKey(item)}:${item.when}:${lead}`;
        if (delivered.current.has(key) || read(key)) continue;
        try {
          const registration =
            "serviceWorker" in navigator
              ? await navigator.serviceWorker.getRegistration()
              : undefined;
          if (!active) return;
          const options = {
            body: `${item.title} · ${item.when.slice(0, 10)} ${clockLabel(item.when.slice(11))} Manila`,
            icon: "/icons/icon-192.png",
            tag: key,
          };
          const title =
            item.kind === "bill"
              ? "Payment reminder"
              : item.kind === "output"
                ? "Output deadline"
                : "Activity reminder";
          delivered.current.add(key);
          if (registration?.active)
            await registration.showNotification(title, options);
          else new Notification(title, options);
          write(key, "sent");
        } catch {
          delivered.current.delete(key);
          if (active)
            setMessage(
              "Browser alert delivery failed. Your reminders are listed here.",
            );
          return;
        }
      }
    }
    void deliver();
    return () => {
      active = false;
    };
  }, [
    quiet,
    available,
    enabled,
    planner.agenda,
    planner.now,
    preference,
    bills,
  ]);

  const count = upcoming.length;
  const content = (
    <>
      {new Date(planner.today).getUTCDay() === 0 && (
        <a
          className="mb-3 block rounded-xl bg-emerald-300/10 p-3 text-sm text-emerald-200"
          href="#reports"
          onClick={() => setOpen(false)}
        >
          View your Sunday report
        </a>
      )}
      <p className="text-xs">
        Alerts run while the app is open. Sleeping devices may delay delivery.
      </p>
      <label>
        <input
          type="checkbox"
          checked={quiet}
          onChange={(e) => {
            write(preference + ":quiet", String(e.target.checked));
            quietHours(e.target.checked);
          }}
        />{" "}
        Quiet from 10 PM to 7 AM Manila
      </label>
      <button
        onClick={() => {
          write(preference + ":snooze", String(Date.now() + 1800000));
          setMessage("Alerts paused for 30 minutes");
        }}
      >
        Pause 30 min
      </button>
      <p className="font-semibold">Due within 48 hours</p>
      <ul className="my-2 max-h-64 space-y-2 overflow-auto text-sm">
        {upcoming.map((item) => (
          <li key={item.kind === "bill" ? "wallet/" + item.id : itemKey(item)}>
            {item.kind === "bill" ? (
              <a
                className="text-emerald-100 underline"
                onClick={() => setOpen(false)}
                href="#wallet-plan"
              >
                {item.title}
              </a>
            ) : onSelect ? (
              <button
                type="button"
                className="text-left text-emerald-100 underline"
                onClick={() => {
                  onSelect(item.when.slice(0, 10));
                  setOpen(false);
                }}
              >
                {item.title}
              </button>
            ) : (
              <a
                className="text-emerald-100 underline"
                href={item.kind === "output" ? "#outputs" : "#calendar"}
              >
                {item.title}
              </a>
            )}
            <p className="text-xs text-emerald-100/65">
              {item.when.replace("T", " · ")} Manila
            </p>
          </li>
        ))}
      </ul>
      {billError && (
        <p role="alert" className="text-amber-200">
          Unable to check payment reminders.
        </p>
      )}
      {!count && !billError && (
        <p className="mb-3 text-sm text-emerald-100/70">
          Nothing due in this window.
        </p>
      )}
      <button
        type="button"
        disabled={!available || asking}
        aria-pressed={enabled}
        onClick={() => void toggle()}
        className="rounded-lg border border-emerald-400/30 px-3 py-2 text-sm disabled:opacity-50"
      >
        {asking
          ? "Requesting…"
          : enabled
            ? "Turn notifications off"
            : "Enable notifications"}
      </button>
      {message && (
        <p role="status" className="mt-2 text-xs text-amber-200">
          {message}
        </p>
      )}
    </>
  );

  if (!bell) {
    return (
      <details className="pointer-events-auto mt-3 rounded-2xl border border-emerald-500/25 bg-[#091914]/90 p-3">
        <summary className="cursor-pointer text-sm text-emerald-100">
          48-hour reminders · {count}
        </summary>
        <div className="mt-3">{content}</div>
      </details>
    );
  }

  return (
    <div className="relative z-30" ref={root}>
      <button
        type="button"
        ref={trigger}
        aria-label={`Reminders, ${count} due within 48 hours`}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="relative grid size-11 place-items-center rounded-full border border-emerald-500/25 bg-[#0D231C]"
      >
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          aria-hidden="true"
        >
          <path d="M5 17h14l-2-3V9a5 5 0 0 0-10 0v5zM10 20a2 2 0 0 0 4 0" />
        </svg>
        <span className="absolute -top-1 -right-1 rounded-full bg-[#00F59B] px-1.5 text-[10px] font-bold text-emerald-950">
          {count}
        </span>
      </button>
      {open && (
        <div className="absolute top-13 right-0 w-[min(19rem,85vw)] rounded-xl border border-emerald-400/30 bg-[#0a1c16] p-4 shadow-2xl">
          {content}
        </div>
      )}
    </div>
  );
}
