import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Duvo AI",
  description: "Agentic Q&A powered by Claude",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="bg-white text-gray-900 antialiased">{children}</body>
    </html>
  );
}
