import type { Metadata } from "next";
import "@fontsource-variable/inter/index.css";
import "@fontsource/jetbrains-mono/latin-400.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "CompilerX — Classroom code editor",
  description: "Write code, run programs and manage your classroom in CompilerX.",
  icons: {icon: "/favicon.svg", shortcut: "/favicon.svg"},
};

export default function RootLayout({children}: {children: React.ReactNode}) {
  return <html lang="en"><body>{children}</body></html>;
}
