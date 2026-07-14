import type { Metadata } from "next";
import "../styles/globals.css";

export const metadata: Metadata = {
  title: "Quorum – On-Chain DAO Governance",
  description: "Create and govern token-based DAOs on Stellar Soroban",
  openGraph: {
    title: "Quorum",
    description: "On-chain governance for Stellar Soroban",
    type: "website",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
