import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "BuKi · A shop of your own",
  description: "Run your own small hotpot shop in Jianyang, 1994.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
