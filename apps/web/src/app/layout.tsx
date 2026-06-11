import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "SaaS Packages",
  description: "Monorepo with reusable SaaS packages",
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
