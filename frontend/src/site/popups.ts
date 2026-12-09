import type { SiteBanner } from './types';

/** Website page a pop-up can be limited to (the owner picks these; same list as Banner::PAGES). */
export type PopupPage = 'home' | 'menu' | 'offers' | 'reserve' | 'rooms';

export function pageOf(pathname: string): PopupPage | null {
  if (pathname === '/' || pathname === '') return 'home';
  const first = pathname.split('/')[1];
  return (['menu', 'offers', 'reserve', 'rooms'] as const).find((p) => p === first) ?? null;
}

const DAY = 86_400_000;
const GAP: Record<string, number> = { daily: DAY, weekly: 7 * DAY };

export interface PopupContext {
  page: PopupPage | null;
  cartCount: number;
  /** True on a visitor's first visit to this website. */
  firstVisit: boolean;
  now: number;
  /** When this visitor last saw the pop-up (any visit), or null. */
  lastShown: (id: number) => number | null;
  /** Already seen during this visit. */
  seenThisVisit: (id: number) => boolean;
}

/**
 * The pop-up to show now, if any: the first live one (owner's order) that fits this page, its kind
 * (welcome = first visit only, cart = only with dishes in the cart) and how often it may show.
 */
export function pickPopup(banners: SiteBanner[], c: PopupContext): SiteBanner | null {
  return (
    banners.find((b) => {
      if (b.placement !== 'popup') return false;
      if (b.pages?.length && (!c.page || !b.pages.includes(c.page))) return false;
      if (b.kind === 'welcome' && !c.firstVisit) return false;
      if (b.kind === 'cart' && c.cartCount === 0) return false;
      if (c.seenThisVisit(b.id)) return false;
      const last = c.lastShown(b.id);
      const freq = b.frequency ?? 'session';
      if (freq === 'once' && last !== null) return false;
      if (GAP[freq] && last !== null && c.now - last < GAP[freq]) return false;
      return true;
    }) ?? null
  );
}
