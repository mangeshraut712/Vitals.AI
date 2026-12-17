import { withBasePath } from "@/lib/runtime/paths";
import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { ThemeProvider } from "next-themes";
import { Toaster } from "@/components/ui/sonner";
import "./globals.css";

const isIndexableDeployment =
  process.env.NODE_ENV === "production" && process.env.VERCEL_ENV !== "preview";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
  display: "swap",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Vitals.AI — Privacy-First Health Dashboard",
    template: "%s | Vitals.AI",
  },
  manifest: withBasePath("/manifest.json"),
  description:
    "AI-powered health dashboard with biomarker analysis, biological age tracking, and digital twin visualization. Your data never leaves your machine.",
  icons: {
    icon: [
      { url: "/favicon.ico" },
      { url: withBasePath("/icons/vitals-logo.png"), type: "image/png" },
    ],
    shortcut: "/favicon.ico",
    apple: withBasePath("/icons/vitals-logo.png"),
  },
  keywords: [
    "health dashboard",
    "biomarkers",
    "biological age",
    "PhenoAge",
    "health tracking",
    "AI health",
    "privacy-first",
    "digital twin",
  ],
  authors: [{ name: "OpenHealth Contributors" }],
  openGraph: {
    title: "Vitals.AI — Privacy-First Health Dashboard",
    description:
      "AI-powered health dashboard with biomarker analysis, biological age tracking, and digital twin visualization.",
    type: "website",
    locale: "en_US",
  },
  robots: {
    index: isIndexableDeployment,
    follow: isIndexableDeployment,
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f8fafc" },
    { media: "(prefers-color-scheme: dark)", color: "#0f1117" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        <ThemeProvider
          attribute="class"
          defaultTheme="dark"
          enableSystem
          disableTransitionOnChange
        >
          {children}
          <Toaster
            position="bottom-right"
            richColors
            closeButton
            toastOptions={{
              className: "vitals-card",
            }}
          />
        </ThemeProvider>
      <script dangerouslySetInnerHTML={{ __html: `(() => {
  const now = Date.now();
  if (now < Date.parse('2026-12-06T16:30:00Z') || now >= Date.parse('2027-01-05T16:30:00Z')) return;
  if (location.hostname !== 'mangeshraut712.github.io' || !location.pathname.startsWith('/Vitals.AI/')) return;
  if (navigator.globalPrivacyControl || navigator.doNotTrack === '1' || navigator.webdriver) return;
  function countVisibleLoad() {
    if (document.visibilityState !== 'visible') return;
    document.removeEventListener('visibilitychange', countVisibleLoad);
    fetch('https://ruugmnbhnxjhpgruwbym.supabase.co/rest/v1/rpc/pages_load_dec26', {
      method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer',
      headers: { 'Content-Type': 'application/json', apikey: 'sb_publishable_00p1XBidZT370zLjO2VDQg_NSZRbodS' },
      body: JSON.stringify({ site_code: 'vitals' }), keepalive: true
    }).catch(() => {});
  }
  document.addEventListener('visibilitychange', countVisibleLoad);
  countVisibleLoad();
})();` }} />
      </body>
    </html>
  );
}
