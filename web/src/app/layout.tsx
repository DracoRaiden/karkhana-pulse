import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Karkhana Pulse",
  description:
    "WhatsApp-native Digital Production Twin and AI Floor Manager (Synthetic Data)",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
