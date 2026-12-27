import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Arko — AI architectural design",
  description: "Turn a written idea or a 2D floor plan into an interactive 3D space with Arko.",
  icons: { icon: "/arko.svg" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
