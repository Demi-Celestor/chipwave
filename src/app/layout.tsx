import type { Metadata, Viewport } from "next";
import { Space_Grotesk, IBM_Plex_Mono, Press_Start_2P } from "next/font/google";
import "./globals.css";
import { Toaster } from "@/components/ui/toaster";

const grotesk = Space_Grotesk({
  variable: "--font-grotesk",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const plexMono = IBM_Plex_Mono({
  variable: "--font-plex",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

const pressStart = Press_Start_2P({
  variable: "--font-press",
  subsets: ["latin"],
  weight: ["400"],
});

export const metadata: Metadata = {
  title: "CHIPWAVE — CHIP-8 STUDIO · A computer within a computer",
  description:
    "An interactive playground for a machine that existed long before the modern web. A real CHIP-8 virtual machine, built from scratch: play it in the Arcade, watch it think in the Lab, and write software for it in the Forge.",
  keywords: ["CHIP-8", "emulator", "CHIPWAVE", "debugger", "assembler", "retro computing", "COSMAC VIP", "1977"],
  authors: [{ name: "CHIPWAVE" }],
  icons: { icon: "/logo.svg" },
  openGraph: {
    title: "CHIPWAVE — CHIP-8 STUDIO",
    description: "A computer within a computer. A real CHIP-8 VM, built from scratch.",
    siteName: "CHIPWAVE",
    type: "website",
  },
};

export const viewport: Viewport = {
  themeColor: "#0A0B10",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        className={`${grotesk.variable} ${plexMono.variable} ${pressStart.variable} antialiased bg-canvas text-ink`}
      >
        {children}
        <Toaster />
      </body>
    </html>
  );
}
