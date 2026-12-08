export type OrderStatus = 'new' | 'preparing' | 'ready' | 'served' | 'cancelled';

export interface PhotoCredit {
  creator: string;
  license: string;
  url: string;
}

export interface Photo {
  src: string;
  /** Present for openly licensed stock photos; null for the restaurant's own uploads. */
  credit: PhotoCredit | null;
}

export interface Item {
  id: string;
  category: string;
  name: string;
  price: number;
  description: string;
  veg: boolean;
  spicy: boolean;
  popular: boolean;
  available: boolean;
  /** Price of a half portion; null when the dish only comes in one size. */
  halfPrice: number | null;
  /** A bar item: shown in the drinks part of the menu, without a veg/non-veg mark. */
  drink: boolean;
  photo: Photo | null;
  /** The licensed photo the dish shipped with, so an upload can be undone. */
  stockPhoto: Photo | null;
}

export interface Restaurant {
  name: string;
  tagline: string;
  address: string;
  currency: string;
  /** The restaurant's UPI ID (like vinanti@okaxis). Empty hides UPI payment on the bill. */
  upiId: string;
}

export interface Table {
  id: string;
  name: string;
  token: string;
  /** The bill this table's new orders join; replaced when staff mark it paid. */
  billId: string;
  billOpenedAt: string;
}

export type Portion = 'half' | 'full';
export type PayMethod = 'cash' | 'upi' | 'card';

/** A table's bill once staff have marked it paid. */
export interface Bill {
  id: string;
  tableId: string;
  tableName: string;
  openedAt: string;
  closedAt: string;
  total: number;
  orders: number;
  method: PayMethod;
}

export interface OrderLine {
  itemId: string;
  name: string;
  price: number;
  qty: number;
  veg: boolean;
  /** Only set for dishes that come in half and full portions. */
  portion?: Portion;
  drink?: boolean;
  /** When the kitchen started this dish. Dishes are cooked one after another, not all at once. */
  cookingAt?: string;
  /** When the kitchen marked this dish ready. */
  doneAt?: string;
}

/** Where one dish of an order is: waiting its turn, on the fire, or done. */
export type LineState = 'queued' | 'cooking' | 'ready';

export interface Order {
  id: string;
  number: number;
  tableId: string;
  tableName: string;
  billId: string;
  lines: OrderLine[];
  note: string;
  currency: string;
  total: number;
  status: OrderStatus;
  createdAt: string;
  updatedAt: string;
  history: { status: OrderStatus; at: string }[];
}

export interface Db {
  version: number;
  secret: string;
  counter: number;
  restaurant: Restaurant;
  tables: Table[];
  items: Item[];
  orders: Order[];
  bills: Bill[];
}

export interface MenuPayload {
  restaurant: Restaurant;
  categories: string[];
  items: Item[];
}

export interface WaiterCall {
  id: string;
  tableId: string;
  tableName: string;
  reason: 'assist' | 'bill' | 'water';
  at: string;
}

export type StaffRole = 'admin' | 'kitchen';

/** What a guest sees on the table's bill page. */
export interface TableBill {
  table: { name: string };
  restaurant: { name: string; currency: string };
  billId: string;
  openedAt: string;
  orders: Order[];
  total: number;
  /** A ready-made upi://pay link for the exact total, or null when no UPI ID is set or nothing is owed. */
  upiLink: string | null;
}

/** Open bill per table, for staff. */
export interface OpenBill {
  tableId: string;
  tableName: string;
  billId: string;
  openedAt: string;
  total: number;
  orders: number;
  /** Orders on this bill still with the kitchen. */
  cooking: number;
}

export interface SalesReport {
  from: string;
  to: string;
  revenue: number;
  orders: number;
  items: number;
  average: number;
  days: { date: string; orders: number; revenue: number }[];
  best: { name: string; qty: number; revenue: number }[];
  methods: { method: PayMethod; bills: number; total: number }[];
}
