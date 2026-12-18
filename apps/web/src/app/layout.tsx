import type { Metadata } from "next";
import { en } from "@/messages/en";
import "./globals.css";

export const metadata: Metadata = {
  title: en.app.name,
  description: en.app.description,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased" suppressHydrationWarning>
      <body className="min-h-full bg-[var(--gms-bg-canvas)] text-[var(--gms-text-primary)]">
        {children}
      </body>
    </html>
  );
}
