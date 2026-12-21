import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "BuKi · The family hotpot restaurant",
  description: "Run a family hotpot restaurant on a coastal street.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
