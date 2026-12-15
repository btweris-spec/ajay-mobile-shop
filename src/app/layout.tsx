import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AJAY MOBILE SHOP | Mobile Parts & Compatibility",
  description:
    "Browse mobile parts compatibility by category, brand, and equivalent model at AJAY MOBILE SHOP in Raebareli, Uttar Pradesh. Call 9651198682 or 7992173502.",
  applicationName: "AJAY MOBILE SHOP",
  keywords: [
    "AJAY MOBILE SHOP",
    "mobile shop Raebareli",
    "mobile parts compatibility",
    "Raebareli Uttar Pradesh",
  ],
  icons: { icon: "/favicon.ico" },
  openGraph: {
    title: "AJAY MOBILE SHOP | Mobile Parts & Compatibility",
    description:
      "Search mobile parts compatibility by category, brand, and equivalent model in Raebareli, Uttar Pradesh.",
    siteName: "AJAY MOBILE SHOP",
    locale: "en_IN",
    type: "website",
  },
  twitter: {
    card: "summary",
    title: "AJAY MOBILE SHOP | Mobile Parts & Compatibility",
    description:
      "Search mobile parts compatibility by category, brand, and equivalent model in Raebareli, Uttar Pradesh.",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en-IN">
      <body>{children}</body>
    </html>
  );
}
