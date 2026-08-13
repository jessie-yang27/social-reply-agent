import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Social Reply Agent",
  description: "Agent, tool use, RAG, and guardrails demo for a social media reply agent.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
