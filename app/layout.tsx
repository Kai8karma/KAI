import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Providers } from "@/components/Providers";
import { BottomNav } from "@/components/BottomNav";

export const metadata: Metadata = {
  title: "KAI · Council Mesh",
  description: "One Council for all your AI subscriptions. Ask once, vote, ship with proof.",
  manifest: "/manifest.json",
  applicationName: "KAI",
  appleWebApp: { capable: true, title: "KAI", statusBarStyle: "black-translucent" },
  icons: {
    icon: [
      { url: "/icons/favicon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180" }],
  },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0A0A0B",
};

// Dark by default; applied before paint to avoid a flash.
const themeScript = `try{var p=JSON.parse(localStorage.getItem('kai-prefs')||'{}');if((p.state&&p.state.theme)!=='light')document.documentElement.classList.add('dark')}catch(e){document.documentElement.classList.add('dark')}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <Providers>
          <div className="md:flex md:min-h-screen">
            <BottomNav />
            <main className="pb-safe mx-auto w-full min-w-0 max-w-5xl px-4 pt-[max(1rem,env(safe-area-inset-top))] md:pb-10 md:pl-8">{children}</main>
          </div>
        </Providers>
      </body>
    </html>
  );
}
