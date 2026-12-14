"use client";

import dynamic from "next/dynamic";

import {
  useEffect,
  useState,
  type ComponentProps,
} from "react";

import type DesktopComponent from "./SeraaaDesktop";

type Props = ComponentProps<
  typeof DesktopComponent
>;

const DEVICE_KEY =
  "emerald-seraaa-laptop-enabled";

const SeraaaDesktop = dynamic(
  () => import("./SeraaaDesktop"),
  {
    ssr: false,
    loading: () => null,
  }
);

type BrowserNavigator = Navigator & {
  userAgentData?: {
    mobile?: boolean;
    platform?: string;
  };
};

function isMobileDevice(): boolean {
  if (typeof window === "undefined") {
    return true;
  }

  const browser =
    navigator as BrowserNavigator;

  const userAgent = browser.userAgent;

  const mobilePlatform =
    browser.userAgentData?.mobile === true;

  const mobileUserAgent =
    /Android|iPhone|iPad|iPod|Mobile|IEMobile|Opera Mini/i.test(
      userAgent
    );

  const iPadDesktopMode =
    /Macintosh/i.test(userAgent) &&
    browser.maxTouchPoints > 1;

  return (
    mobilePlatform ||
    mobileUserAgent ||
    iPadDesktopMode
  );
}

function isActivated(): boolean {
  try {
    return (
      localStorage.getItem(DEVICE_KEY) ===
      "true"
    );
  } catch {
    return false;
  }
}

export default function SeraaaDeskbot(
  props: Props
) {
  const [allowed, setAllowed] =
    useState(false);

  useEffect(() => {
    function checkDevice() {
      if (isMobileDevice()) {
        setAllowed(false);

        return;
      }

      setAllowed(isActivated());
    }

    function handleStorage(
      event: StorageEvent
    ) {
      if (
        event.key === DEVICE_KEY ||
        event.key === null
      ) {
        checkDevice();
      }
    }

    checkDevice();

    window.addEventListener(
      "storage",
      handleStorage
    );

    window.addEventListener(
      "pageshow",
      checkDevice
    );

    return () => {
      window.removeEventListener(
        "storage",
        handleStorage
      );

      window.removeEventListener(
        "pageshow",
        checkDevice
      );
    };
  }, []);

  if (!allowed) {
    return null;
  }

  return <SeraaaDesktop {...props} />;
}