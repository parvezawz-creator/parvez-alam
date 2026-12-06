import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'MALAMAL 365 — Multi-Platform Gaming Arena',
  description: 'Server-authoritative virtual-coin online gaming ecosystem.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-[#060918] text-slate-100 antialiased">{children}</body>
    </html>
  );
}
