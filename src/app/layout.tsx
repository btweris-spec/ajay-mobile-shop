import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Combo Solution | Mobile Parts & Compatibility",
  description: "Combo Solution by Ajay Mobile Shop, Raebareli — mobile spare parts compatibility catalog, universal folders, glass, batteries and more. Call 9651198682 or 7992173502.",
  applicationName: "Combo Solution",
  icons: { apple: "/combo-solution.png" },
  keywords: "AJAY MOBILE SHOP, mobile shop Raebareli, mobile parts compatibility, Combo Solution, charging flex, PCB",
  openGraph: {
    title: "Combo Solution | Mobile Parts & Compatibility",
    description: "Search mobile parts compatibility by category, brand and model in Raebareli, Uttar Pradesh.",
    siteName: "Combo Solution",
    url: "https://rajmobile.shop/",
    images: [{url: "https://rajmobile.shop/combo-solution.png", width: 512, height: 512, alt: "Combo Solution"}],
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
