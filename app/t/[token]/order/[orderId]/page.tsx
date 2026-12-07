import { getDb, tableByToken } from '@/server/store';
import OrderStatus from './OrderStatus';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Your order · Vinanti' };

type Props = { params: Promise<{ token: string; orderId: string }> };

export default async function OrderPage({ params }: Props) {
  const { token, orderId } = await params;
  const table = tableByToken(token);
  const order = getDb().orders.find((o) => o.id === orderId);
  if (!table || !order || order.tableId !== table.id) {
    return (
      <main className="guest c-center">
        <div className="notice">
          <h1>Order not found</h1>
          <p>It may belong to another table. Scan the QR on your table to see the menu.</p>
        </div>
      </main>
    );
  }
  return <OrderStatus token={token} initial={order} />;
}
