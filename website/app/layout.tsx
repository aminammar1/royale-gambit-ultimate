import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono, IBM_Plex_Sans, Playfair_Display } from "next/font/google";
import "./globals.css";

const serif = Playfair_Display({ subsets: ["latin"], weight: ["700", "900"], style: ["normal", "italic"], variable: "--font-serif" });
const sans = IBM_Plex_Sans({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-sans" });
const mono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-mono" });

const description =
  "A free chess training app for Windows, macOS and Linux: play ten world champions, review your games with a coach, solve puzzles that climb with you, and learn from lessons, YouTube videos and your own books. Stockfish 19 inside.";

export const metadata: Metadata = {
  metadataBase: new URL("https://royale-gambit-ultimate.vercel.app"),
  title: "Royale Gambit Ultimate: a chess training app for your desktop",
  description,
  openGraph: {
    title: "Royale Gambit Ultimate",
    description,
    images: [{ url: "/screens/title-night.webp", width: 1901, height: 1059, alt: "The title screen of Royale Gambit" }],
    type: "website",
  },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = { themeColor: "#000000", colorScheme: "dark" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${serif.variable} ${sans.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
