import type { Metadata } from 'next';
import { menuPayload, tableByToken } from '@/server/store';
import Menu from './Menu';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ token: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { token } = await params;
  const table = tableByToken(token);
  const { restaurant } = menuPayload();
  return { title: table ? `${restaurant.name} · ${table.name}` : restaurant.name };
}

export default async function TablePage({ params }: Props) {
  const { token } = await params;
  const table = tableByToken(token);
  if (!table) {
    return (
      <main className="guest c-center">
        <div className="notice">
          <h1>This QR code isn’t active</h1>
          <p>It may have been replaced. Please ask a member of staff for the current one.</p>
        </div>
      </main>
    );
  }
  return <Menu token={token} initial={{ table: { name: table.name }, ...menuPayload() }} />;
}
