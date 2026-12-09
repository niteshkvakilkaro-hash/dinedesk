import { create } from 'zustand';

/**
 * Dishes a guest hearted on this business's website. Kept in this browser only (per site), so
 * no account is needed; the menu can then show "Favourites" first.
 */
const KEY = 'dd_favs';

function load(): number[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((n) => Number.isInteger(n)).slice(0, 200) : [];
  } catch {
    return [];
  }
}

interface FavState {
  ids: number[];
  ready: boolean;
  /** Read the saved hearts once, after the page is on screen (the server-rendered page has none). */
  init: () => void;
  toggle: (id: number) => void;
}

export const useFavourites = create<FavState>((set, get) => ({
  ids: [],
  ready: false,
  init: () => {
    if (!get().ready) set({ ids: load(), ready: true });
  },
  toggle: (id) => {
    const ids = get().ids.includes(id) ? get().ids.filter((x) => x !== id) : [id, ...get().ids].slice(0, 200);
    try {
      localStorage.setItem(KEY, JSON.stringify(ids));
    } catch {
      /* private mode: favourites last for this visit */
    }
    set({ ids });
  },
}));
