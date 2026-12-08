'use client';

import { useEffect, useId, useRef, useState, type ReactNode, type SVGProps } from 'react';
import { api, staff } from '@/lib/client';
import { thumbSrc } from '@/lib/photo';
import type { Photo } from '@/lib/types';

// One icon family: 24px grid, 1.75 stroke, round caps. Drawn here so there's no icon font.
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
  camera: 'M4 8h3l2-3h6l2 3h3v11H4zM12 17a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z',
  pin: 'M12 21s7-6.2 7-11.5a7 7 0 1 0-14 0C5 14.8 12 21 12 21zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  undo: 'M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3',
  check: 'M5 12.5l4.5 4.5L19 7.5',
} as const;

export type IconName = keyof typeof ICONS;

export function Icon({ name, size = 20, ...rest }: { name: IconName; size?: number } & SVGProps<SVGSVGElement>) {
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

// A wax-seal edge: 36 scallops around a 100-unit circle.
const SEAL_EDGE = (() => {
  const n = 36;
  let d = '';
  for (let i = 0; i < n * 2; i++) {
    const a = (i / (n * 2)) * Math.PI * 2 - Math.PI / 2;
    const r = i % 2 ? 46.2 : 50;
    d += `${i ? 'L' : 'M'}${(50 + r * Math.cos(a)).toFixed(2)} ${(50 + r * Math.sin(a)).toFixed(2)}`;
  }
  return `${d}Z`;
})();

/** Gilt (or oxblood) seal medallion; the text inside is real text. */
export function Seal({ children, className = '', tone = 'gilt' }: { children: ReactNode; className?: string; tone?: 'gilt' | 'ox' }) {
  const id = useId().replace(/:/g, '');
  return (
    <span className={`seal ${tone} ${className}`}>
      <svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">
        <defs>
          <radialGradient id={`sheen${id}`} cx="38%" cy="30%" r="75%">
            <stop offset="0" stopColor={tone === 'ox' ? '#a43a30' : '#f0d79a'} />
            <stop offset="0.55" stopColor={tone === 'ox' ? '#82261f' : '#cfa758'} />
            <stop offset="1" stopColor={tone === 'ox' ? '#5c1712' : '#a77e32'} />
          </radialGradient>
        </defs>
        <path className="seal-edge" d={SEAL_EDGE} />
        <circle cx="50" cy="50" r="41" fill={`url(#sheen${id})`} />
        <circle className="seal-ring" cx="50" cy="50" r="41" />
        <circle className="seal-ring" cx="50" cy="50" r="37.5" />
      </svg>
      <span className="seal-text">{children}</span>
    </span>
  );
}

export function DietMark({ veg }: { veg: boolean }) {
  return (
    <span className={`diet ${veg ? 'veg' : 'nonveg'}`} role="img" aria-label={veg ? 'Vegetarian' : 'Non-vegetarian'}>
      <span />
    </span>
  );
}

export function DishPhoto({
  photo,
  name,
  className = '',
  eager = false,
  large = false,
}: {
  photo: Photo | null;
  name: string;
  className?: string;
  eager?: boolean;
  /** The full-size copy, for the hero and the dish sheet. Rows use the small copy. */
  large?: boolean;
}) {
  // 0: preferred copy, 1: full-size fallback (a photo with no small copy), 2: give up and show the letter tile.
  // Errors are remembered per src, so a newly uploaded photo gets a fresh try.
  const [errors, setErrors] = useState<{ src: string; n: number } | null>(null);
  const attempt = errors && errors.src === photo?.src ? errors.n : 0;
  if (!photo || attempt > 1 || (large && attempt > 0)) {
    return (
      <span className={`dish-photo empty ${className}`} aria-hidden="true">
        {name.charAt(0)}
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- photos are pre-sized webp, and uploads are served by Express
    <img
      className={`dish-photo ${className}`}
      src={large || attempt === 1 ? photo.src : thumbSrc(photo.src)}
      alt={name}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      onError={() => setErrors({ src: photo.src, n: attempt + 1 })}
    />
  );
}

export function Stepper({ value, onChange, label, size = 'md' }: { value: number; onChange: (n: number) => void; label: string; size?: 'md' | 'lg' }) {
  if (!value) {
    return (
      <button className={`add ${size}`} onClick={() => onChange(1)} aria-label={`Add ${label}`}>
        Add <Icon name="plus" size={16} />
      </button>
    );
  }
  return (
    <div className={`stepper ${size}`} role="group" aria-label={`${label} quantity`}>
      <button onClick={() => onChange(value - 1)} aria-label={`One less ${label}`}>
        <Icon name="minus" size={18} />
      </button>
      <output aria-live="polite">{value}</output>
      <button onClick={() => onChange(value + 1)} aria-label={`One more ${label}`} disabled={value >= 20}>
        <Icon name="plus" size={18} />
      </button>
    </div>
  );
}

export function Sheet({ open, onClose, title, children, className = '' }: { open: boolean; onClose: () => void; title: string; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className={`sheet ${className}`}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      aria-label={title}
    >
      {open && children}
    </dialog>
  );
}

export function SheetHead({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <div className="sheet-head">
      <h2>{title}</h2>
      <button className="icon-btn" onClick={onClose} aria-label="Close">
        <Icon name="close" size={18} />
      </button>
    </div>
  );
}

export function Notice({ title, body, children }: { title: string; body?: string; children?: ReactNode }) {
  return (
    <div className="notice">
      <h1>{title}</h1>
      {body && <p>{body}</p>}
      {children}
    </div>
  );
}

/**
 * Kitchen and admin sit behind a staff PIN. The owner's PIN opens both; the kitchen PIN
 * (when one is set) opens only the kitchen board, so admin asks for the owner's.
 */
export function StaffGate({ children, title, owner = false }: { children: ReactNode; title: string; owner?: boolean }) {
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const allowed = () => Boolean(staff.get()) && (!owner || staff.role() === 'admin');

  useEffect(() => {
    setAuthed(allowed());
    const onLogout = () => setAuthed(false);
    window.addEventListener('vinanti:logout', onLogout);
    return () => window.removeEventListener('vinanti:logout', onLogout);
  }, []);

  if (authed === null) return null;
  if (authed) return <>{children}</>;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const { token, role } = await api<{ token: string; role: 'admin' | 'kitchen' }>('/api/staff/login', { method: 'POST', body: { pin } });
      if (owner && role !== 'admin') {
        setError('That PIN opens the kitchen board only. Enter the owner’s PIN.');
        setPin('');
        return;
      }
      staff.set(token, role);
      setAuthed(true);
    } catch (err) {
      setError((err as Error).message);
      setPin('');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="gate">
      <form onSubmit={submit} className="gate-card paper">
        <h1>{title}</h1>
        <p className="muted">
          {owner && staff.get() ? 'You’re signed in with the kitchen PIN. Admin needs the owner’s PIN.' : 'Staff only. Enter the PIN to continue.'}
        </p>
        <label className="field">
          <span>PIN</span>
          <input autoFocus inputMode="numeric" autoComplete="off" type="password" value={pin} onChange={(e) => setPin(e.target.value)} />
        </label>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button className="btn-primary block" disabled={busy || !pin}>
          {busy ? 'Checking…' : 'Open'}
        </button>
      </form>
    </main>
  );
}

export function logout() {
  staff.clear();
  window.dispatchEvent(new Event('vinanti:logout'));
}
