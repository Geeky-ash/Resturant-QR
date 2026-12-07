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
  photo: Photo | null;
  /** The licensed photo the dish shipped with, so an upload can be undone. */
  stockPhoto: Photo | null;
}

export interface Restaurant {
  name: string;
  tagline: string;
  address: string;
  currency: string;
}

export interface Table {
  id: string;
  name: string;
  token: string;
}

export interface OrderLine {
  itemId: string;
  name: string;
  price: number;
  qty: number;
  veg: boolean;
}

export interface Order {
  id: string;
  number: number;
  tableId: string;
  tableName: string;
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
}

export interface MenuPayload {
  restaurant: Restaurant;
  categories: string[];
  items: Item[];
}

export interface WaiterCall {
  id: string;
  tableName: string;
  reason: 'assist' | 'bill' | 'water';
  at: string;
}
