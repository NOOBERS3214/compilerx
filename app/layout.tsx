import type { Metadata } from "next";
import "@fontsource-variable/inter/index.css";
import "@fontsource/jetbrains-mono/latin-400.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "CompilerX — Online code editor",
  description: "Write code, test it with custom input and see results from JDoodle in your browser.",
  icons: {icon: "/favicon.svg", shortcut: "/favicon.svg"},
};

export default function RootLayout({children}: {children: React.ReactNode}) {
  return <html lang="en"><body>{children}</body></html>;
}
