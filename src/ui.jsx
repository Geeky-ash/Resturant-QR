import { useEffect, useRef, useState } from 'react';
import { api, staff } from './lib.js';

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
      <button onClick={() => onChange(value - 1)} aria-label={`One less ${label}`}>−</button>
      <output aria-live="polite">{value}</output>
      <button onClick={() => onChange(value + 1)} aria-label={`One more ${label}`} disabled={value >= 20}>+</button>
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
          <button className="icon-btn" onClick={onClose} aria-label="Close">✕</button>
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
        <p className="eyebrow">Staff only</p>
        <h1>{title}</h1>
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
