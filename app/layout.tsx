import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
// Elsie and Elsie Swash Caps (SIL Open Font License) stand in for Runiga, which is licensed for personal use only.
import '@fontsource/elsie/400.css';
import '@fontsource/elsie/900.css';
import '@fontsource/elsie-swash-caps/400.css';
import '@fontsource-variable/jost';
import './globals.css';
import './styles/guest.css';
import './styles/tracker.css';
import './styles/staff.css';

export const metadata: Metadata = {
  title: 'Vinanti · Order at your table',
  description: 'Browse the Vinanti Restaurant & Bar menu and order from your table in Panjim.',
  icons: {
    icon: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%23123229'/%3E%3Ccircle cx='16' cy='16' r='11.5' fill='none' stroke='%23c9a050' stroke-width='1.2'/%3E%3Cpath d='M10.5 10.5l5.5 12 5.5-12' fill='none' stroke='%23f4ead3' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E",
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#123229',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
