import { useEffect, useRef, useState } from 'react';
import { api, staff } from './lib.js';

// One icon family: 24px grid, 1.75 stroke, round caps. Drawn here so there's no icon font to load.
const ICONS = {
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  close: 'M6 6l12 12M18 6L6 18',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  bell: 'M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15L6 16zM10 20.5a2 2 0 0 0 4 0',
  receipt: 'M6 3h12v18l-3-2-3 2-3-2-3 2V3zM9 8h6M9 12h6M9 16h3',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4',
  lock: 'M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5z',
  sound: 'M4 9v6h4l5 4V5L8 9H4zM16.5 8.5a5 5 0 0 1 0 7',
  mute: 'M4 9v6h4l5 4V5L8 9H4zM17 9l4 6M21 9l-4 6',
  print: 'M7 9V3h10v6M7 17H4v-7h16v7h-3M7 14h10v7H7z',
};

export function Icon({ name, size = 20, ...rest }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className="icon"
      {...rest}
    >
      <path d={ICONS[name]} />
    </svg>
  );
}

export function DietMark({ veg }) {
  return (
    <span className={`diet ${veg ? 'veg' : 'nonveg'}`} role="img" aria-label={veg ? 'Vegetarian' : 'Non-vegetarian'}>
      <span />
    </span>
  );
}

export function Stepper({ value, onChange, label }) {
  if (!value) {
    return (
      <button className="add" onClick={() => onChange(1)} aria-label={`Add ${label}`}>
        Add
      </button>
    );
  }
  return (
    <div className="stepper" role="group" aria-label={`${label} quantity`}>
      <button onClick={() => onChange(value - 1)} aria-label={`One less ${label}`}><Icon name="minus" size={18} /></button>
      <output aria-live="polite">{value}</output>
      <button onClick={() => onChange(value + 1)} aria-label={`One more ${label}`} disabled={value >= 20}><Icon name="plus" size={18} /></button>
    </div>
  );
}

export function Sheet({ open, onClose, title, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className="sheet"
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      aria-label={title}
    >
      <div className="sheet-body">
        <div className="sheet-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="close" size={18} /></button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

export function Notice({ title, body, children }) {
  return (
    <div className="notice">
      <h1>{title}</h1>
      {body && <p>{body}</p>}
      {children}
    </div>
  );
}

/** Wraps kitchen/admin screens behind the staff PIN. */
export function StaffGate({ children, title }) {
  const [authed, setAuthed] = useState(() => Boolean(staff.get()));
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const onLogout = () => setAuthed(false);
    window.addEventListener('rqr:logout', onLogout);
    return () => window.removeEventListener('rqr:logout', onLogout);
  }, []);

  if (authed) return children;

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const { token } = await api('/api/staff/login', { method: 'POST', body: { pin } });
      staff.set(token);
      setAuthed(true);
    } catch (err) {
      setError(err.message);
      setPin('');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="gate">
      <form onSubmit={submit} className="gate-card">
        <h1>{title}</h1>
        <p className="muted">Staff only. Enter the PIN to continue.</p>
        <label className="field">
          <span>PIN</span>
          <input
            autoFocus
            inputMode="numeric"
            autoComplete="off"
            type="password"
            value={pin}
            onChange={(e) => setPin(e.target.value)}
          />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn-primary block" disabled={busy || !pin}>{busy ? 'Checking…' : 'Open'}</button>
      </form>
    </main>
  );
}

export function logout() {
  staff.clear();
  window.dispatchEvent(new Event('rqr:logout'));
}
