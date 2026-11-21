import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import DataNotice from "./components/DataNotice";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Live Transit Map",
  description: "Live map of transit routes and vehicles in Metro Vancouver and Toronto.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      {/* Page content fills the space above the data notices, so nothing can cover them. */}
      <body className="flex h-dvh flex-col overflow-hidden">
        {children}
        <DataNotice />
      </body>
    </html>
  );
}
