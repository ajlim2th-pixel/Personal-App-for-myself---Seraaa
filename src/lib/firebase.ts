"use client";

import { getApp, getApps, initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import {
  collection,
  initializeFirestore,
  persistentLocalCache,
  memoryLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from "firebase/firestore";

const config = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

const ownerUid = process.env.NEXT_PUBLIC_FIREBASE_OWNER_UID?.trim();

export function configuredOwner(): string {
  if (!ownerUid) {
    throw new Error("Set NEXT_PUBLIC_FIREBASE_OWNER_UID and restart Next.js.");
  }
  return ownerUid;
}

export function getWorkspaceUid() {
  const uid = getClientAuth().currentUser?.uid;
  if (!uid) throw new Error("Sign in to access your workspace.");
  return uid;
}
export function isWorkspaceOwner() {
  return getWorkspaceUid() === configuredOwner();
}
function getClientApp() {
  if (typeof window === "undefined") {
    throw new Error("The Firebase browser client requires a browser.");
  }

  if (
    !config.apiKey ||
    !config.authDomain ||
    !config.projectId ||
    !config.appId
  ) {
    throw new Error(
      "Complete the Firebase web configuration and restart Next.js.",
    );
  }

  return getApps().some((app) => app.name === "[DEFAULT]")
    ? getApp()
    : initializeApp(config);
}

export function getClientAuth() {
  return getAuth(getClientApp());
}

// Keep one configured Firestore instance across Next.js development refreshes.
const client = globalThis as typeof globalThis & {
  commandCenterFirestore?: Firestore;
};

export function getOwnerFirestore(): Firestore {
  const app = getClientApp();
  const user = getAuth(app).currentUser;

  if (!user) {
    throw new Error("Sign in to your workspace.");
  }

  if (!client.commandCenterFirestore) {
    client.commandCenterFirestore = initializeFirestore(app, {
      localCache:
        sessionStorage.getItem("shared") === "yes"
          ? memoryLocalCache()
          : persistentLocalCache({
              tabManager: persistentMultipleTabManager(),
            }),
    });
  }

  return client.commandCenterFirestore;
}

export type OwnerCollection =
  | "noteTemplates"
  | "noteIndex"
  | "reviewCards"
  | "coursePlans"
  | "expenses"
  | "attendance"
  | "attendanceLimits"
  | "walletPlan"
  | "studySessions"
  | "gradebooks"
  | "habits"
  | "archive"
  | "notes"
  | "projects"
  | "preferences"
  | "accounts"
  | "reminders"
  | "schedule"
  | "outputs";

export function ownerCollection(name: OwnerCollection) {
  return collection(getOwnerFirestore(), "users", getWorkspaceUid(), name);
}
