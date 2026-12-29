/**
 * Indian financial years (1 April – 31 March), labelled "2026-27". Dates are YYYY-MM-DD in the
 * business's own time zone (callers pass the business's today).
 */

export function fyOf(date: string): string {
  const [y, m] = date.split('-').map(Number);
  const start = m >= 4 ? y : y - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
}

export function fyRange(fy: string): { from: string; to: string } {
  const start = Number(fy.slice(0, 4));
  return { from: `${start}-04-01`, to: `${start + 1}-03-31` };
}

/** The year before ("2026-27" → "2025-26"). */
export function fyBefore(fy: string): string {
  const start = Number(fy.slice(0, 4)) - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
}

/** This year so far and all of last year, as date ranges (never past today). */
export function fyPresets(today: string) {
  const current = fyOf(today);
  const last = fyBefore(current);
  return [
    { key: 'thisFy' as const, fy: current, from: fyRange(current).from, to: today },
    { key: 'lastFy' as const, fy: last, ...fyRange(last) },
  ];
}

/** The months of a year ("2026-04" … "2027-03") up to today's month. */
export function fyMonths(fy: string, today: string): string[] {
  const start = Number(fy.slice(0, 4));
  const out: string[] = [];
  for (let i = 0; i < 12; i++) {
    const y = start + Math.floor((3 + i) / 12);
    const m = ((3 + i) % 12) + 1;
    const key = `${y}-${String(m).padStart(2, '0')}`;
    if (key > today.slice(0, 7)) break;
    out.push(key);
  }
  return out;
}
