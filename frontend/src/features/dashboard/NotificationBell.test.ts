import { describe, expect, it } from 'vitest';
import { ago } from './NotificationBell';

describe('ago', () => {
  const now = Date.parse('2026-12-09T12:00:00Z');
  it('says how long ago an alert came in', () => {
    expect(ago('2026-12-09T11:59:40Z', now, 'en')).toBe('this minute');
    expect(ago('2026-12-09T11:55:00Z', now, 'en')).toBe('5 min. ago');
    expect(ago('2026-12-09T09:00:00Z', now, 'en')).toBe('3 hr. ago');
    expect(ago('2026-12-08T10:00:00Z', now, 'en')).toBe('yesterday');
    expect(ago(null, now, 'en')).toBe('');
  });
});
