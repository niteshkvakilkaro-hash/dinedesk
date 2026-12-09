import { describe, expect, it } from 'vitest';
import { allDay, clock, kitchenStats, urgency, waitedSeconds, type BoardTicket } from './board';

const now = Date.parse('2026-12-09T12:00:00Z');
const ago = (min: number) => new Date(now - min * 60000).toISOString();
const item = (name: string, quantity = 1, extra: Partial<BoardTicket['items'][number]> = {}) => ({ name, variant_name: null, food_type: 'veg' as const, quantity, done: false, ...extra });
const ticket = (status: BoardTicket['status'], minutes: number, items = [item('Naan')], readyAfter?: number): BoardTicket => ({
  status,
  created_at: ago(minutes),
  ready_at: readyAfter === undefined ? null : ago(minutes - readyAfter),
  items,
});

describe('kitchen board', () => {
  it('times tickets', () => {
    expect(waitedSeconds(ago(2), now)).toBe(120);
    expect(waitedSeconds(new Date(now + 5000).toISOString(), now)).toBe(0);
    expect(clock(425)).toBe('7:05');
    expect(clock(3725)).toBe('1:02:05');
  });

  it('goes amber then red, and is calm once ready', () => {
    expect(urgency(ticket('new', 3), now)).toBe('ok');
    expect(urgency(ticket('preparing', 12), now)).toBe('slow');
    expect(urgency(ticket('new', 25), now)).toBe('late');
    expect(urgency(ticket('ready', 40), now)).toBe('done');
  });

  it('adds up what is still to cook', () => {
    const lines = allDay([
      ticket('new', 1, [item('Naan', 2), item('Dal', 1)]),
      ticket('preparing', 5, [item('Naan', 3), item('Dal', 1, { variant_name: 'Half' }), item('Lassi', 4, { done: true })]),
      ticket('ready', 9, [item('Naan', 10)]),
    ]);
    expect(lines.map((l) => [l.name, l.variant, l.quantity])).toEqual([['Naan', null, 5], ['Dal', null, 1], ['Dal', 'Half', 1]]);
  });

  it('works out the header numbers', () => {
    const s = kitchenStats([ticket('new', 25), ticket('preparing', 4), ticket('ready', 30, undefined, 12)], [ticket('served', 50, undefined, 18)], now);
    expect(s).toEqual({ active: 2, late: 1, avgPrep: 15, oldest: 1500 });
    expect(kitchenStats([], [], now)).toEqual({ active: 0, late: 0, avgPrep: null, oldest: null });
  });
});
