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
  /** GST in percent (5 for most restaurants). 0 means no GST line on the bill. */
  gstRate: number;
  /** True when menu prices already include GST: the bill shows the GST inside the total instead of adding it. */
  gstInclusive: boolean;
  /** The restaurant's GST number, printed on bills. Empty leaves it off. */
  gstin: string;
  /** Service charge in percent. Guests choose to add it; it is never on a bill by default. 0 hides it. */
  serviceRate: number;
  /** Hold the first order from a table until staff confirm someone is really sitting there. */
  confirmFirstOrder: boolean;
}

export interface Table {
  id: string;
  name: string;
  token: string;
  /** The bill this table's new orders join; replaced when staff mark it paid. */
  billId: string;
  billOpenedAt: string;
  /** The bill staff have confirmed (by accepting its first order). Orders on it skip the check. */
  trustedBill?: string;
  /** The guest (or staff, at the guest's request) added the service charge to the open bill. */
  service?: boolean;
  /** Bill number, given the first time the open bill is printed so the reprint and the paid bill match. */
  billNumber?: number;
}

export type Portion = 'half' | 'full';
export type PayMethod = 'cash' | 'upi' | 'card';

/** How a bill adds up. Every amount is in the restaurant's currency. */
export interface Totals {
  /** The dishes at menu prices. */
  subtotal: number;
  serviceRate: number;
  service: number;
  gstRate: number;
  /** GST on the dishes and service charge; already inside the subtotal when gstInclusive. */
  gst: number;
  gstInclusive: boolean;
  /** To the nearest rupee. */
  roundOff: number;
  total: number;
}

/** A table's bill once staff have marked it paid. */
export interface Bill {
  id: string;
  /** Running bill number, 1, 2, 3… (0 for bills paid before numbering existed). */
  number: number;
  tableId: string;
  tableName: string;
  openedAt: string;
  closedAt: string;
  /** What was paid, tax included. */
  total: number;
  totals: Totals;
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
  /** First order from a table nobody has confirmed yet: it waits for staff before the kitchen cooks it. */
  held?: boolean;
}

export interface Db {
  version: number;
  secret: string;
  counter: number;
  /** Last bill number given out. */
  billCounter: number;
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
  /** serviceRate is what the guest may add (0: no service charge offered). */
  restaurant: { name: string; currency: string; serviceRate: number };
  billId: string;
  openedAt: string;
  orders: Order[];
  /** The grand total to pay, tax included (same as totals.total). */
  total: number;
  totals: Totals;
  /** Whether the guest added the service charge. */
  service: boolean;
  /** A ready-made upi://pay link for the exact total, or null when no UPI ID is set or nothing is owed. */
  upiLink: string | null;
}

/** Open bill per table, for staff. */
export interface OpenBill {
  tableId: string;
  tableName: string;
  billId: string;
  openedAt: string;
  /** To pay, tax included. */
  total: number;
  totals: Totals;
  service: boolean;
  orders: number;
  /** Orders on this bill still with the kitchen. */
  cooking: number;
}

/** Everything a printed customer bill needs. */
export interface BillSlip {
  number: number;
  restaurant: { name: string; address: string; gstin: string; currency: string };
  tableName: string;
  openedAt: string;
  /** Set once paid. */
  closedAt?: string;
  method?: PayMethod;
  /** Same dish and price across rounds merged into one line. */
  lines: { name: string; qty: number; price: number; amount: number }[];
  totals: Totals;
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
  /** From the bills paid in the period. */
  paid: { bills: number; total: number; gst: number; service: number };
}
