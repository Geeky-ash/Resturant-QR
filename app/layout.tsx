import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import '@fontsource/gloock';
import '@fontsource-variable/figtree';
import './globals.css';

export const metadata: Metadata = {
  title: 'Vinanti · Order at your table',
  description: 'Browse the Vinanti Restaurant & Bar menu and order from your table in Panjim.',
  icons: {
    icon: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%2315110d'/%3E%3Cpath d='M8 9l8 15 8-15' fill='none' stroke='%23eaa53f' stroke-width='3' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E",
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#15110d',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
