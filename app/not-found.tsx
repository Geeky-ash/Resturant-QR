import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="guest c-center">
      <div className="notice">
        <h1>Page not found</h1>
        <p>If you’re at a table, scan the QR code on it to open the menu.</p>
        <Link className="btn-ghost" href="/">
          Go to the start page
        </Link>
      </div>
    </main>
  );
}
