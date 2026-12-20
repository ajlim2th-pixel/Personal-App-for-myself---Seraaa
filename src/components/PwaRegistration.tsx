"use client";

import { useEffect, useSyncExternalStore } from "react";

type Shell = "checking" | "ready" | "unavailable";
let status: Shell = "checking";
const observers = new Set<() => void>();
function subscribe(fn: () => void) {
  observers.add(fn);
  return () => {
    observers.delete(fn);
  };
}
export function useOfflineShell() {
  return useSyncExternalStore(
    subscribe,
    () => status,
    () => "checking" as const,
  );
}

export default function PwaRegistration() {
  useEffect(() => {
    let live = true;
    const update = (state: Shell) => {
      if (!live) return;
      status = state;
      observers.forEach((fn) => fn());
    };
    if (
      process.env.NODE_ENV !== "production" ||
      !window.isSecureContext ||
      !("serviceWorker" in navigator)
    ) {
      update("unavailable");
      return;
    }
    const sw = navigator.serviceWorker;
    let timer: number;
    let port: MessagePort | undefined;
    function check() {
      if (!live) return;
      const worker = sw.controller;
      if (!worker) return;
      clearTimeout(timer);
      port?.close();
      const { port1, port2 } = new MessageChannel();
      port = port1;
      timer = window.setTimeout(() => {
        port1.close();
        update("unavailable");
      }, 20000);
      port1.onmessage = (e) => {
        clearTimeout(timer);
        port1.close();
        update(e.data?.ready ? "ready" : "unavailable");
      };
      worker.postMessage({ type: "CHECK_OFFLINE", online: navigator.onLine }, [
        port2,
      ]);
    }
    async function register() {
      try {
        const registration = await sw.register("/sw.js", {
          scope: "/",
          updateViaCache: "none",
        });
        const worker = registration.installing;
        worker?.addEventListener("statechange", () => {
          if (worker.state === "redundant" && !sw.controller)
            update("unavailable");
        });
        if (!worker && !registration.active && !registration.waiting)
          update("unavailable");
        if (registration.active) check();
      } catch {
        if (sw.controller) check();
        else update("unavailable");
      }
    }
    sw.addEventListener("controllerchange", check);
    window.addEventListener("pageshow", check);
    window.addEventListener("online", register);
    check();
    if (navigator.onLine) void register();
    else if (!sw.controller) update("unavailable");
    return () => {
      live = false;
      clearTimeout(timer);
      port?.close();
      sw.removeEventListener("controllerchange", check);
      window.removeEventListener("pageshow", check);
      window.removeEventListener("online", register);
    };
  }, []);
  return null;
}
