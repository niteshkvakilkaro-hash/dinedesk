import { describe, expect, it } from 'vitest';
import { pageOf, pickPopup, type PopupContext } from './popups';
import type { SiteBanner } from './types';

const b = (id: number, extra: Partial<SiteBanner> = {}) => ({ id, placement: 'popup', kind: 'offer', title: `P${id}`, frequency: 'session', pages: null, ...extra }) as SiteBanner;
const ctx = (extra: Partial<PopupContext> = {}): PopupContext => ({ page: 'home', cartCount: 0, firstVisit: false, now: 10 * 86_400_000, lastShown: () => null, seenThisVisit: () => false, ...extra });

describe('pageOf', () => {
  it('maps paths to pop-up pages', () => {
    expect(pageOf('/')).toBe('home');
    expect(pageOf('/menu')).toBe('menu');
    expect(pageOf('/rooms/deluxe')).toBe('rooms');
    expect(pageOf('/checkout')).toBeNull();
  });
});

describe('pickPopup', () => {
  it('skips bars, other pages and pop-ups already seen this visit', () => {
    expect(pickPopup([b(1, { placement: 'bar' }), b(2, { pages: ['menu'] }), b(3)], ctx())?.id).toBe(3);
    expect(pickPopup([b(3)], ctx({ seenThisVisit: () => true }))).toBeNull();
    expect(pickPopup([b(2, { pages: ['menu'] })], ctx({ page: null }))).toBeNull();
  });
  it('shows welcome pop-ups on a first visit and cart reminders only with dishes in the cart', () => {
    expect(pickPopup([b(1, { kind: 'welcome' })], ctx())).toBeNull();
    expect(pickPopup([b(1, { kind: 'welcome' })], ctx({ firstVisit: true }))?.id).toBe(1);
    expect(pickPopup([b(2, { kind: 'cart' })], ctx())).toBeNull();
    expect(pickPopup([b(2, { kind: 'cart' })], ctx({ cartCount: 2 }))?.id).toBe(2);
  });
  it('respects how often a pop-up may show', () => {
    const now = 10 * 86_400_000;
    const hoursAgo = (h: number) => () => now - h * 3_600_000;
    expect(pickPopup([b(1, { frequency: 'once' })], ctx({ lastShown: hoursAgo(24 * 30) }))).toBeNull();
    expect(pickPopup([b(1, { frequency: 'daily' })], ctx({ lastShown: hoursAgo(5) }))).toBeNull();
    expect(pickPopup([b(1, { frequency: 'daily' })], ctx({ lastShown: hoursAgo(25) }))?.id).toBe(1);
    expect(pickPopup([b(1, { frequency: 'weekly' })], ctx({ lastShown: hoursAgo(24 * 3) }))).toBeNull();
    expect(pickPopup([b(1, { frequency: 'session' })], ctx({ lastShown: hoursAgo(1) }))?.id).toBe(1);
  });
});
