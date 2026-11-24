import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Air Writing Pro — Draw with Your Hand",
  description:
    "A gesture-controlled virtual whiteboard powered by your camera. No stylus, no touchscreen — just your hand and AI.",
  keywords: ["air writing", "hand gesture", "whiteboard", "mediapipe", "canvas"],
  openGraph: {
    title: "Air Writing Pro",
    description: "Draw in the air with your hand — real-time gesture whiteboard",
    type: "website",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
