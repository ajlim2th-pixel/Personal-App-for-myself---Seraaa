import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import AuthGuard from "@/components/AuthGuard";
import PwaRegistration from "@/components/PwaRegistration";
import "./globals.css";

export const metadata: Metadata = {
  title: "Command Center",
  applicationName: "Command Center",
  description: "Your personal overview of finances, time, and deliverables.",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    title: "Command Center",
    statusBarStyle: "black-translucent",
  },
  icons: {
    icon: [
      { url: "/icons/command-center.svg", type: "image/svg+xml" },
      { url: "/icons/icon-192.png", type: "image/png", sizes: "192x192" },
    ],
    apple: [
      {
        url: "/icons/apple-touch-icon.png",
        type: "image/png",
        sizes: "180x180",
      },
    ],
  },
};

export const viewport: Viewport = {
  themeColor: "#030B08",
  colorScheme: "dark",
  viewportFit: "cover",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <PwaRegistration />
        <div style={{ paddingTop: "env(safe-area-inset-top)" }}>
          <AuthGuard>{children}</AuthGuard>
        </div>
      </body>
    </html>
  );
}