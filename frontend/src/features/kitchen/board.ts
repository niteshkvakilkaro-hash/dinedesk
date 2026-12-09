/**
 * Kitchen screen maths, kept pure so it is easy to test: how long a ticket has waited,
 * how urgent it is, the "all day" totals chefs batch-cook from, and the header numbers.
 */
export interface BoardItem {
  name: string;
  variant_name: string | null;
  food_type: 'veg' | 'non_veg' | 'egg';
  quantity: number;
  done: boolean;
}

export interface BoardTicket {
  status: 'new' | 'preparing' | 'ready' | 'served' | 'cancelled';
  created_at: string;
  ready_at: string | null;
  items: BoardItem[];
}

/** Minutes a ticket is allowed before it shows amber, then red. */
export const SLOW_AFTER = 10;
export const LATE_AFTER = 20;

/** Whole seconds since the ticket came in (never negative if this screen's clock is behind). */
export function waitedSeconds(createdAt: string, now: number): number {
  return Math.max(0, Math.floor((now - new Date(createdAt).getTime()) / 1000));
}

/** "7:05" for a timer; past an hour "1:02:05". */
export function clock(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = String(seconds % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

export type Urgency = 'ok' | 'slow' | 'late' | 'done';

export function urgency(ticket: Pick<BoardTicket, 'status' | 'created_at'>, now: number): Urgency {
  if (ticket.status === 'ready' || ticket.status === 'served') return 'done';
  const mins = waitedSeconds(ticket.created_at, now) / 60;
  return mins >= LATE_AFTER ? 'late' : mins >= SLOW_AFTER ? 'slow' : 'ok';
}

export interface AllDayLine {
  key: string;
  name: string;
  variant: string | null;
  food_type: BoardItem['food_type'];
  quantity: number;
}

/** Everything still to cook across new and preparing tickets, biggest count first. */
export function allDay(tickets: BoardTicket[]): AllDayLine[] {
  const lines = new Map<string, AllDayLine>();
  for (const k of tickets) {
    if (k.status !== 'new' && k.status !== 'preparing') continue;
    for (const i of k.items) {
      if (i.done) continue;
      const key = `${i.name}\u0000${i.variant_name ?? ''}`;
      const line = lines.get(key);
      if (line) line.quantity += i.quantity;
      else lines.set(key, { key, name: i.name, variant: i.variant_name, food_type: i.food_type, quantity: i.quantity });
    }
  }
  return [...lines.values()].sort((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name));
}

export interface KitchenStats {
  active: number;
  late: number;
  /** Average minutes from ticket in to ready, over recent finished tickets; null when none. */
  avgPrep: number | null;
  /** Seconds the oldest unfinished ticket has waited; null when none. */
  oldest: number | null;
}

export function kitchenStats(tickets: BoardTicket[], served: BoardTicket[], now: number): KitchenStats {
  const cooking = tickets.filter((k) => k.status === 'new' || k.status === 'preparing');
  const finished = [...tickets, ...served].filter((k) => k.ready_at);
  const preps = finished.map((k) => (new Date(k.ready_at!).getTime() - new Date(k.created_at).getTime()) / 60000).filter((m) => m >= 0);
  return {
    active: cooking.length,
    late: cooking.filter((k) => urgency(k, now) === 'late').length,
    avgPrep: preps.length ? Math.round(preps.reduce((a, b) => a + b, 0) / preps.length) : null,
    oldest: cooking.length ? Math.max(...cooking.map((k) => waitedSeconds(k.created_at, now))) : null,
  };
}
