import type { Metadata, Viewport } from "next";
import { Baloo_2, Mukta } from "next/font/google";
import type { ReactNode } from "react";
import "./globals.css";

const display = Baloo_2({ subsets: ["latin", "devanagari"], weight: ["600", "700"], variable: "--display" });
const body = Mukta({ subsets: ["latin", "devanagari"], weight: ["400", "600"], variable: "--body" });

export const metadata: Metadata = {
  title: "Genie by Twiggy",
  description: "Order food by chatting. Genie knows your diet and allergies, and never orders without your yes.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0f4a38" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en" className={`${display.variable} ${body.variable}`}><body>{children}</body></html>;
}
