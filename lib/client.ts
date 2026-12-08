'use client';

import { io, type Socket } from 'socket.io-client';
import type { LineState, OrderLine, OrderStatus, PayMethod, StaffRole } from './types';

const TOKEN_KEY = 'vinanti.staff';
const ROLE_KEY = 'vinanti.role';

export const staff = {
  get: () => (typeof window === 'undefined' ? null : localStorage.getItem(TOKEN_KEY)),
  /** Which PIN signed in. The server checks every request; this only shapes the screens. */
  role: (): StaffRole | null => (typeof window === 'undefined' ? null : (localStorage.getItem(ROLE_KEY) as StaffRole | null) ?? 'admin'),
  set: (t: string, role: StaffRole) => {
    localStorage.setItem(TOKEN_KEY, t);
    localStorage.setItem(ROLE_KEY, role);
  },
  clear: () => {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(ROLE_KEY);
  },
};

/** "Butter Chicken (half)" for portioned lines, the plain name otherwise. */
export const lineName = (l: Pick<OrderLine, 'name' | 'portion'>) => (l.portion ? `${l.name} (${l.portion})` : l.name);

/** A dish with neither time set is still waiting its turn. */
export const lineState = (l: Pick<OrderLine, 'cookingAt' | 'doneAt'>): LineState => (l.doneAt ? 'ready' : l.cookingAt ? 'cooking' : 'queued');

export const LINE_LABEL: Record<LineState, string> = { queued: 'In queue', cooking: 'Cooking', ready: 'Ready' };

export const METHOD_LABEL: Record<PayMethod, string> = { cash: 'Cash', upi: 'UPI', card: 'Card' };

export class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

type ApiOptions = { method?: string; body?: unknown; auth?: boolean; raw?: Blob };

export async function api<T = unknown>(path: string, { method = 'GET', body, auth = false, raw }: ApiOptions = {}): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (raw) headers['content-type'] = raw.type || 'application/octet-stream';
  if (auth) headers.authorization = `Bearer ${staff.get() ?? ''}`;
  let res: Response;
  try {
    res = await fetch(path, { method, headers, body: raw ?? (body === undefined ? undefined : JSON.stringify(body)) });
  } catch {
    throw new ApiError('Can’t reach the restaurant right now. Check your connection.', 0);
  }
  if (res.status === 204) return null as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && auth) {
      staff.clear();
      window.dispatchEvent(new Event('vinanti:logout'));
    }
    throw new ApiError(data.error || 'Something went wrong. Please try again.', res.status);
  }
  return data as T;
}

export function connect({ asStaff = false } = {}): Socket {
  return io({ auth: asStaff ? { token: staff.get() } : {}, transports: ['websocket', 'polling'] });
}

export function money(value: number, currency = '₹') {
  const n = Number(value) || 0;
  return `${currency}${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}

export const pad = (n: number) => String(n).padStart(3, '0');

export const minutesSince = (iso: string, now = Date.now()) => Math.max(0, Math.floor((now - Date.parse(iso)) / 60_000));

export const waitLabel = (mins: number) => (mins < 60 ? `${mins}m` : `${Math.floor(mins / 60)}h ${mins % 60}m`);

export const clockTime = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

export const STATUS_LABEL: Record<OrderStatus, string> = {
  new: 'New',
  preparing: 'Cooking',
  ready: 'Ready',
  served: 'Served',
  cancelled: 'Cancelled',
};

export function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

/** Two-tone chime for new kitchen tickets, made with WebAudio so there's no sound file to ship. */
export function chime() {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    [880, 1320].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = freq;
      const t = ctx.currentTime + i * 0.16;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.4);
    });
    setTimeout(() => ctx.close(), 900);
  } catch {
    /* audio stays blocked until the page is tapped once; the ticket still flashes */
  }
}
