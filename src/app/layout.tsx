import type { Metadata, Viewport } from "next";
import { Inter, Saira_Condensed } from "next/font/google";
import Script from "next/script";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin", "latin-ext"] });
const saira = Saira_Condensed({
  variable: "--font-saira",
  subsets: ["latin", "latin-ext"],
  weight: ["500", "600", "700"],
});

const DESCRIPTION = "Kviz općeg znanja. Jedna utakmica dnevno, osam pitanja. Što je tvoj odgovor rjeđi, to lopta ide dalje.";

export const metadata: Metadata = {
  metadataBase: new URL("https://dnevniderbi.com"),
  title: "Dnevni derbi",
  description: DESCRIPTION,
  // The card WhatsApp, Viber and Facebook show next to a shared link.
  openGraph: {
    type: "website",
    url: "/",
    siteName: "Dnevni derbi",
    locale: "bs_BA",
    title: "Dnevni derbi · kviz općeg znanja",
    description: DESCRIPTION,
    images: [{ url: "/brand/dijeljenje.jpg", width: 1200, height: 630, alt: "Dnevni derbi, kviz općeg znanja" }],
  },
  twitter: { card: "summary_large_image" },
  appleWebApp: { capable: true, title: "Derbi", statusBarStyle: "black" },
  icons: { apple: "/icons/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  themeColor: "#12261A",
};

/**
 * Chrome offers "install" once per visit, often before the game has loaded or
 * while a match is on. Keep the offer from the first moment, for the button on "Danas".
 */
const CATCH_INSTALL = `addEventListener("beforeinstallprompt",function(e){e.preventDefault();window.__installPrompt=e;dispatchEvent(new Event("install-ready"))});`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="bs" className={`${inter.variable} ${saira.variable} h-full antialiased`}>
      <body className="min-h-full">
        <Script id="catch-install" strategy="beforeInteractive">
          {CATCH_INSTALL}
        </Script>
        {children}
      </body>
    </html>
  );
}
