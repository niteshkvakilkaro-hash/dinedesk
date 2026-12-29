import { describe, expect, it } from 'vitest';
import { fyBefore, fyMonths, fyOf, fyPresets, fyRange } from './fy';
import { quickCash } from '@/features/pos/BillDialog';

describe('financial years', () => {
  it('runs April to March', () => {
    expect(fyOf('2026-12-19')).toBe('2026-27');
    expect(fyOf('2027-03-31')).toBe('2026-27');
    expect(fyOf('2027-04-01')).toBe('2027-28');
    expect(fyOf('2099-06-01')).toBe('2099-00');
    expect(fyRange('2025-26')).toEqual({ from: '2025-04-01', to: '2026-03-31' });
    expect(fyBefore('2026-27')).toBe('2025-26');
  });

  it('gives this year so far and last year', () => {
    expect(fyPresets('2026-12-19')).toEqual([
      { key: 'thisFy', fy: '2026-27', from: '2026-04-01', to: '2026-12-19' },
      { key: 'lastFy', fy: '2025-26', from: '2025-04-01', to: '2026-03-31' },
    ]);
  });

  it('lists the months up to now', () => {
    expect(fyMonths('2026-27', '2026-06-10')).toEqual(['2026-04', '2026-05', '2026-06']);
    expect(fyMonths('2025-26', '2026-12-19')).toHaveLength(12);
    expect(fyMonths('2025-26', '2026-12-19').at(-1)).toBe('2026-03');
  });
});

describe('quick cash', () => {
  it('offers exact and the next notes', () => {
    expect(quickCash(136)).toEqual([136, 200, 500, 2000]);
    expect(quickCash(500)).toEqual([500, 2000]);
    expect(quickCash(2450.5)).toEqual([2450.5, 2500, 4000]);
    expect(quickCash(0)).toEqual([]);
  });
});
