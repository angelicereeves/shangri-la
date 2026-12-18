import type {
  Metadata,
  Viewport,
} from "next";

import {
  Outfit,
  Manrope,
  Playfair_Display,
} from "next/font/google";

import { AuthProvider } from "@/providers/AuthProvider";

import { ThemeProvider } from "@/providers/ThemeProvider";
import { ToastProvider } from "@/components/shared/ToastProvider";
import { ConfirmationProvider } from "@/components/shared/ConfirmationProvider";

import { DEFAULT_THEME } from "@/config/themes";

import "./globals.css";

const outfit = Outfit({
  variable: "--font-outfit",
  subsets: ["latin"],
  display: "swap",
});

const manrope = Manrope({
  variable: "--font-manrope",
  subsets: ["latin"],
  display: "swap",
});

const playfair = Playfair_Display({
  variable: "--font-playfair",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Shangri-La",
    template: "%s | Shangri-La",
  },

  description:
    "Your personal sanctuary for intentional living, wellness, self-discovery and meaningful growth.",

  applicationName: "Shangri-La",

  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Shangri-La",
  },

  formatDetection: {
    telephone: false,
  },

  robots: {
    index: false,
    follow: false,
  },
};

export const viewport: Viewport = {
  width: "device-width",

  initialScale: 1,

  viewportFit: "cover",

  themeColor: "#F0F9F4",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      data-theme={DEFAULT_THEME}
      data-mode="light"
      data-reduced-motion="false"
      data-scroll-behavior="smooth"
    >
      <body
        className={`
          ${outfit.variable}
          ${manrope.variable}
          ${playfair.variable}
          antialiased
        `}
      >
        <AuthProvider>
          <ThemeProvider>
            <ToastProvider>
              <ConfirmationProvider>
                {children}
              </ConfirmationProvider>
            </ToastProvider>
          </ThemeProvider>
        </AuthProvider>
      </body>
    </html>
  );
}