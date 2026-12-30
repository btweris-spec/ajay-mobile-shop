import type { Metadata } from "next";
import "./globals.css";

const title = "Combo Solution | Universal Combo & Mobile Parts Finder";
const description =
  "Search by phone model or part code to find universal display combos, batteries and charging PCBs. Use Combo Solution online or download the free Android APK.";
const logo = "https://rajmobile.shop/combo-solution.png";

export const metadata: Metadata = {
  title,
  description,
  applicationName: "Combo Solution",
  icons: { apple: "/combo-solution.png" },
  keywords: "AJAY MOBILE SHOP, mobile shop Raebareli, mobile parts compatibility, Universal Combo, Combo Solution, charging flex, PCB",
  twitter: {
    card: "summary",
    title,
    description,
    images: [{ url: logo, alt: "Combo Solution" }],
  },
  openGraph: {
    title,
    description,
    siteName: "Combo Solution",
    url: "https://rajmobile.shop/",
    images: [{url: logo, width: 512, height: 512, alt: "Combo Solution"}],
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
