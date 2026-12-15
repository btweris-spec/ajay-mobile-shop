import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AJAY MOBILE SHOP | Mobile Parts & Compatibility",
  description: "AJAY MOBILE SHOP, Raebareli — mobile spare parts compatibility catalog, universal folders, glass, batteries and more. Call 9651198682 or 7992173502.",
  applicationName: "AJAY MOBILE SHOP",
  keywords: "AJAY MOBILE SHOP, mobile shop Raebareli, mobile parts compatibility, UNOWORLD",
  openGraph: {
    title: "AJAY MOBILE SHOP | Mobile Parts & Compatibility",
    description: "Search mobile parts compatibility by category, brand and model in Raebareli, Uttar Pradesh.",
    siteName: "AJAY MOBILE SHOP",
    locale: "en_IN",
    type: "website",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
