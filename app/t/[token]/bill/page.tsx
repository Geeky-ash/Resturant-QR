import { menuPayload, tableByToken } from '@/server/store';
import Bill from './Bill';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ token: string }> };

export async function generateMetadata({ params }: Props) {
  const { token } = await params;
  const table = tableByToken(token);
  const { restaurant } = menuPayload();
  return { title: table ? `Your bill · ${table.name} · ${restaurant.name}` : restaurant.name };
}

export default async function BillPage({ params }: Props) {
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
  return <Bill token={token} tableName={table.name} />;
}
