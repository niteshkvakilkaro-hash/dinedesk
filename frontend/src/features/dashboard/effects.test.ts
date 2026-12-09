import { describe, expect, it } from 'vitest';
import { easeOut } from './effects';

describe('easeOut', () => {
  it('starts at 0, ends at 1 and moves fast first', () => {
    expect(easeOut(0)).toBe(0);
    expect(easeOut(1)).toBe(1);
    expect(easeOut(2)).toBe(1);
    expect(easeOut(0.5)).toBeGreaterThan(0.8);
  });
});
