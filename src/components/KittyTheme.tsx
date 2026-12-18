"use client";

import { createContext, useContext, useLayoutEffect, useState } from "react";
import { doc, setDoc } from "firebase/firestore";
import { ownerCollection } from "@/lib/firebase";
import type { Preferences } from "./Library";

export const KittyAccount = createContext(false);
export const useKitty = () => useContext(KittyAccount);

export function KittyArt() {
  return (
    <svg
      className="kitty-art"
      viewBox="0 0 156 114"
      aria-hidden="true"
      fill="none"
    >
      <ellipse cx="78" cy="67" rx="67" ry="45" fill="#F9B8D0" opacity=".35" />
      <path
        fill="#F6C851"
        d="m16 27 3-8 3 8 7 3-7 2-3 8-3-8-7-2zm119 59 2-6 2 6 5 2-5 2-2 6-2-6-5-2z"
      />
      <path
        fill="#F06A9B"
        d="M11 79C-5 68 6 63 11 69c6-7 15 0 0 10M142 45c-13-9-4-13 0-8 5-6 13 0 0 8"
      />
      <g
        stroke="#422732"
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path
          fill="#fff"
          d="M30 47Q26 8 38 13q12 2 23 12 17-4 35 0 11-10 23-11 9-1 6 32 8 10 7 24-1 30-54 30T23 70q-1-13 7-23Z"
        />
        <path d="m33 64-17-2m17 11-17 3m21 5-13 8m98-25 17-2m-16 11 16 3m-20 5 13 8" />
        <g fill="#422732" stroke="none">
          <ellipse cx="51" cy="64" rx="4" ry="5.5" />
          <ellipse cx="104" cy="64" rx="4" ry="5.5" />
          <ellipse cx="44" cy="75" rx="7" ry="3.5" fill="#ffc9d9" />
          <ellipse cx="111" cy="75" rx="7" ry="3.5" fill="#ffc9d9" />
        </g>
        <ellipse
          cx="78"
          cy="72"
          rx="6"
          ry="4"
          fill="#F6C851"
          strokeWidth="2.5"
        />
        <g transform="rotate(22 108 28)" fill="#E54E69">
          <path d="M108 28C91 6 84 11 84 28s8 20 24 0C123 7 132 11 132 28s-8 20-24 0Z" />
          <path
            d="M102 28q-9-7-10 0t10 1m13-1q9-7 10 0t-10 1"
            fill="#fa88a7"
            strokeWidth="2"
          />
          <circle cx="108" cy="28" r="8" fill="#fa7398" />
        </g>
        <path
          fill="#fff"
          d="M37 93a11 10 0 1 1 22 0c0 12-22 12-22 0Zm60 0a11 10 0 1 1 22 0c0 12-22 12-22 0Z"
        />
      </g>
    </svg>
  );
}

export function KittyLoader() {
  return (
    <div className="kitty-loader" role="status" aria-live="polite">
      <KittyArt />
      <span aria-hidden="true">
        <i>♥</i>
        <i>♥</i>
        <i>♥</i>
      </span>
      Tying the bows…
      <div />
      <div />
      <div />
    </div>
  );
}

export function KittySwitch({ dark }: { dark: boolean }) {
  const [error, report] = useState(false);
  const label = dark ? "Switch to porcelain light" : "Switch to velvet dark";
  return (
    <>
      <button
        className="kitty-switch"
        type="button"
        title={label}
        aria-label={label}
        onClick={() => {
          report(false);
          void setDoc(
            doc(ownerCollection("preferences"), "dashboard"),
            { kittyDark: !dark },
            { merge: true },
          ).catch(() => report(true));
        }}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          width="20"
          height="20"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
        >
          {dark ? (
            <>
              <circle cx="12" cy="12" r="4" />
              <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" />
            </>
          ) : (
            <path d="M20.5 15A9 9 0 0 1 9 3.5 9 9 0 1 0 20.5 15Z" />
          )}
        </svg>
      </button>
      {error && (
        <span role="alert" className="kitty-error">
          Couldn’t save appearance. Try again.
        </span>
      )}
    </>
  );
}

function Companion() {
  const [open, toggle] = useState(false);
  const [message, next] = useState(0);
  const messages = [
    "One small step at a time.",
    "A little stretch might feel good.",
    "You’ve got this. Take it at your pace.",
  ];
  return (
    <aside className="kitty-friend">
      {open && <p role="status">{messages[message % messages.length]}</p>}
      <button
        type="button"
        aria-label={open ? "Minimize Kitty" : "Say hello to Kitty"}
        aria-expanded={open}
        onClick={() => {
          if (open) next(message + 1);
          toggle(!open);
        }}
      >
        <KittyArt />
      </button>
    </aside>
  );
}

export function KittyTheme({
  prefs,
  loading,
  companion,
}: {
  prefs?: Preferences;
  loading: boolean;
  companion: boolean;
}) {
  const dark = !!prefs?.kittyDark;
  useLayoutEffect(() => {
    const root = document.documentElement;
    const metas = Array.from(
      document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]'),
    );
    const colors = metas.map((m) => m.content);
    root.dataset.kitty = dark ? "dark" : "light";
    metas.forEach((m) => {
      m.content = dark ? "#1A1217" : "#FFF5F8";
    });
    return () => {
      delete root.dataset.kitty;
      metas.forEach((m, i) => {
        m.content = colors[i];
      });
    };
  }, [dark]);

  return (
    <>
      {loading && <KittyLoader />}
      {prefs?.motion !== "Off" && (
        <div
          className="kitty-sky"
          data-motion={prefs?.motion}
          aria-hidden="true"
        >
          <i>♥</i>
          <i />
          <i>♥</i>
          <i />
          <i>♥</i>
          <i />
        </div>
      )}
      {companion && prefs?.kittyCompanion && <Companion />}
    </>
  );
}
