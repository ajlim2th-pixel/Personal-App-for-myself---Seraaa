"use client";

import { useEffect } from "react";

export default function PwaRegistration() {
  useEffect(() => {
    if (
      process.env.NODE_ENV !== "production" ||
      !window.isSecureContext ||
      !("serviceWorker" in navigator)
    ) {
      return;
    }

    let active = true;

    async function register() {
      await navigator.serviceWorker.register("/sw.js", {
        scope: "/",
        updateViaCache: "none",
      });

      const registration = await navigator.serviceWorker.ready;
      if (!active || !registration.active) return;

      // The first visit can load its scripts before the worker takes control.
      // Warm those public build assets for subsequent offline launches.
      const urls = performance
        .getEntriesByType("resource")
        .map((entry) => new URL(entry.name, location.href))
        .filter((url) =>
          url.origin === location.origin &&
          url.pathname.startsWith("/_next/static/"),
        )
        .map((url) => url.href);

      registration.active.postMessage({
        type: "WARM_STATIC",
        urls: [...new Set(urls)],
      });
    }

    void register().catch((error: unknown) => {
      console.warn("Command Center service worker registration failed.", error);
    });

    return () => {
      active = false;
    };
  }, []);

  return null;
}