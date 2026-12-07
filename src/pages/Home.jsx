import { Link } from 'react-router-dom';

export default function Home({ notFound = false }) {
  return (
    <main className="home">
      <div className="home-inner">
        <p className="eyebrow">{notFound ? 'Page not found' : 'Resturant QR'}</p>
        <h1>
          Scan the table.
          <br />
          <em>Order from the phone.</em>
        </h1>
        <p className="home-lede">
          Every table gets its own QR code. Guests open the menu, pick dishes, and send the order straight to the kitchen
          board. No app to install, no waiting to flag someone down.
        </p>
        <div className="home-links">
          <Link className="home-link" to="/admin">
            <span className="mono">01</span>
            <strong>Admin</strong>
            <span>Edit the menu, print table QR codes, follow orders and revenue.</span>
          </Link>
          <Link className="home-link" to="/kitchen">
            <span className="mono">02</span>
            <strong>Kitchen board</strong>
            <span>Live tickets with a chime, move them from new to cooking to served.</span>
          </Link>
        </div>
        <p className="muted small">Guests never see this page. Their QR opens the menu for their table directly.</p>
      </div>
    </main>
  );
}
