import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Geist, Geist_Mono } from "next/font/google";
import { ClerkProvider } from "@clerk/nextjs";
import { dark } from "@clerk/ui/themes";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AppShell } from "@/components/AppShell";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// Headings only; the optical-size axis gives large headings a tighter, more characterful cut.
const bricolage = Bricolage_Grotesque({
  variable: "--font-display",
  subsets: ["latin"],
  axes: ["opsz"],
});

// Canonical URL for metadata (OG/Twitter images). Set NEXT_PUBLIC_SITE_URL in Vercel for a custom
// domain; otherwise Vercel's production or deployment URL is used automatically.
const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL ??
  (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : process.env.VERCEL_URL
      ? `https://${process.env.VERCEL_URL}`
      : "http://localhost:3000");

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: "Omshukla: Agentic Workspace",
  description:
    "An AI agent that draws and writes alongside you and your team, live.",
  icons: {
    icon: "/icon.png",
    apple: "/apple-icon.png",
  },
  manifest: "/manifest.json",
  // Link previews (Slack, X, iMessage...). metadataBase above makes these absolute URLs.
  openGraph: {
    title: "Omshukla: Agentic Workspace",
    description:
      "An AI agent that draws and writes alongside you and your team, live.",
    images: [
      { url: "/social/og-image.png", width: 1200, height: 630, alt: "Omshukla" },
    ],
  },
  twitter: { card: "summary_large_image", images: ["/social/og-image.png"] },
};

// Mobile browser chrome and native controls follow the same warm-black theme as the app.
export const viewport: Viewport = {
  themeColor: "#090806",
  colorScheme: "dark",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // Omshukla is dark-only, so Clerk's baseTheme is hardcoded to dark rather than synced to a toggle.
    <ClerkProvider
      appearance={{
        theme: dark,
        variables: {
          colorPrimary: "oklch(0.86 0.19 95)",
          colorPrimaryForeground: "oklch(0.15 0.02 95)",
          colorBackground: "oklch(0.175 0.009 95)",
          colorForeground: "oklch(0.965 0.012 95)",
          colorMuted: "oklch(0.21 0.009 95)",
          colorMutedForeground: "oklch(0.70 0.016 95)",
          colorInput: "oklch(0.19 0.01 95)",
          colorInputForeground: "oklch(0.965 0.012 95)",
          colorRing: "oklch(0.86 0.19 95)",
          colorDanger: "oklch(0.68 0.20 27)",
        },
      }}
    >
      <html
        lang="en"
        className={`dark ${geistSans.variable} ${geistMono.variable} ${bricolage.variable} h-full antialiased`}
      >
        <body className="min-h-full flex flex-col">
          <TooltipProvider>
            <AppShell>{children}</AppShell>
          </TooltipProvider>
          <Toaster richColors />
        </body>
      </html>
    </ClerkProvider>
  );
}
