import Link from 'next/link';
import { menuPayload } from '@/server/store';

export const dynamic = 'force-dynamic';

export default function Home() {
  const { restaurant, items } = menuPayload();
  return (
    <main className="home">
      <div className="home-inner">
        <h1>{restaurant.name}</h1>
        <p className="home-lede">
          Table ordering for {restaurant.name}. Each table has its own QR code: guests scan it, browse all {items.length} dishes
          with photos, and their order goes straight to the kitchen board.
        </p>
        <div className="home-links">
          <Link className="home-link paper" href="/admin">
            <strong>Admin</strong>
            <span>Menu, dish photos, table QR codes, today’s orders and revenue.</span>
          </Link>
          <Link className="home-link paper" href="/kitchen">
            <strong>Kitchen board</strong>
            <span>Live tickets with a chime. Move them from new to cooking to served.</span>
          </Link>
        </div>
        <p className="muted small">Guests never see this page. The QR on their table opens the menu directly.</p>
      </div>
    </main>
  );
}
