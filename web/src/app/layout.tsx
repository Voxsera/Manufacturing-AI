import type { Metadata } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import { SessionProvider } from "@/lib/session";
import { DataProvider } from "@/lib/live-data";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Signal — Plant intelligence", template: "%s · Signal" },
  description: "Ask your plant data in plain words. Exact numbers, traceable sources, early warnings.",
};

// Dark is the default. Applies a saved "light" choice before first paint so there is no flash.
const themeScript = `(function(){try{if(localStorage.getItem('signal.theme')==='light'){document.documentElement.classList.remove('dark')}}catch(e){}})();`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`dark ${GeistSans.variable} ${GeistMono.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-full bg-bg text-ink">
        <SessionProvider>
          <DataProvider>{children}</DataProvider>
        </SessionProvider>
      </body>
    </html>
  );
}
