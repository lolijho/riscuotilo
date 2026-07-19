import type { Metadata } from 'next';
import Link from 'next/link';
import './globals.css';

export const metadata: Metadata = {
  title: 'Riscuotilo — Dashboard',
  description: 'Fatture, incassi e solleciti in automatico.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="it">
      <body>
        <div className="topbar">
          <div className="topbar-inner">
            <Link className="logo" href="/">Riscuoti<span>lo</span></Link>
            <nav>
              <Link href="/">Dashboard</Link>
              <Link href="/fatture">Fatture</Link>
            </nav>
          </div>
        </div>
        {children}
      </body>
    </html>
  );
}
