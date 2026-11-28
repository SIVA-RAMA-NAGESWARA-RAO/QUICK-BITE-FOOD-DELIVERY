import type { Metadata } from "next";
import { DM_Sans, Fraunces } from "next/font/google";
import { Footer, Navbar } from "@/components/navbar";
import { Providers } from "@/components/providers";
import "./globals.css";

const dm = DM_Sans({ subsets: ["latin"], variable: "--font-dm", display: "swap" });
const fraunces = Fraunces({ subsets: ["latin"], variable: "--font-fraunces", display: "swap" });

export const metadata: Metadata = {
  title: "QuickBite - food delivery from your neighbourhood kitchens",
  description: "Browse restaurants, order, pay and track your food. Restaurants manage menus and orders in real time.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${dm.variable} ${fraunces.variable}`}>
      <body className="flex min-h-screen flex-col">
        <Providers>
          <Navbar />
          <main className="flex-1">{children}</main>
          <Footer />
        </Providers>
      </body>
    </html>
  );
}
