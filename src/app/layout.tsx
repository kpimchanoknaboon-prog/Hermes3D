import type { Metadata } from "next";
// Fonts are bundled from npm (@fontsource) so the build never fetches Google
// Fonts; its CSS format changed in Dec 2026 and broke next/font/google.
import "@fontsource/bebas-neue/latin-400.css";
import "@fontsource/ibm-plex-sans/latin-400.css";
import "@fontsource/ibm-plex-sans/latin-500.css";
import "@fontsource/ibm-plex-sans/latin-600.css";
import "@fontsource/ibm-plex-sans/latin-700.css";
import "@fontsource/ibm-plex-mono/latin-400.css";
import "@fontsource/ibm-plex-mono/latin-500.css";
import "@fontsource/ibm-plex-mono/latin-600.css";
// Mitr: the round Thai/Latin face of the ship HUD (AO, 5 Dec 2026).
import "@fontsource/mitr/thai-500.css";
import "@fontsource/mitr/latin-500.css";
import "@fontsource/mitr/thai-600.css";
import "@fontsource/mitr/latin-600.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Hermes3D",
  description: "Focused operator studio for the Hermes gateway.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html:
              "(function(){try{var t=localStorage.getItem('theme');var m=window.matchMedia('(prefers-color-scheme: dark)').matches;var d=t?t==='dark':m;document.documentElement.classList.toggle('dark',d);}catch(e){}})();",
          }}
        />
      </head>
      <body className="antialiased">
        <main className="h-screen w-screen overflow-hidden bg-background">{children}</main>
      </body>
    </html>
  );
}
