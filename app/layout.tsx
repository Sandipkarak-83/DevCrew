import "./globals.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "DevCrew | Your team workspace",
  description: "Bring your people, projects, and progress together in DevCrew.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body suppressHydrationWarning style={{ margin: 0, padding: 0 }}>
        {children}
      </body>
    </html>
  );
}
