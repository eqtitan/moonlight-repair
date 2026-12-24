import type { Metadata } from "next"
import "./globals.css"

export const metadata: Metadata = {
  title: "Moonlight",
  description: "Computer repair shop management",
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="h-full dark">
      <body className="min-h-full bg-zinc-950 text-zinc-100">{children}</body>
    </html>
  )
}
