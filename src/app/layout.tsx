import type { Metadata, Viewport } from "next";
import { Inter, Saira_Condensed } from "next/font/google";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin", "latin-ext"] });
const saira = Saira_Condensed({
  variable: "--font-saira",
  subsets: ["latin", "latin-ext"],
  weight: ["500", "600", "700"],
});

export const metadata: Metadata = {
  title: "Dnevni derbi",
  description: "Jedna utakmica dnevno. Osam pitanja. Što je tvoj odgovor rjeđi, to lopta ide dalje.",
  appleWebApp: { capable: true, title: "Derbi", statusBarStyle: "black" },
  icons: { apple: "/icons/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  themeColor: "#0D1A12",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="bs" className={`${inter.variable} ${saira.variable} h-full antialiased`}>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
