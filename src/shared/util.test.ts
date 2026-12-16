import { describe, expect, it } from 'vitest';
import { isLiveNow } from './util';

const now = Date.parse('2026-12-16T23:00:00Z');
const t = (status: string, started: string | null, updated = started ?? '2026-12-01T00:00:00Z') => ({
  status,
  started_at: started,
  updated_at: updated,
  created_at: '2026-12-01T00:00:00Z',
});

describe('LIVE NOW', () => {
  it('shows a tournament started tonight', () => {
    expect(isLiveNow(t('live', '2026-12-16T20:00:00Z'), now)).toBe(true);
  });
  it('hides one left running for days', () => {
    expect(isLiveNow(t('live', '2026-12-11T02:00:00Z'), now)).toBe(false);
  });
  it('keeps a long night going while matches are still being recorded', () => {
    expect(isLiveNow(t('live', '2026-12-15T22:00:00Z', '2026-12-16T22:30:00Z'), now)).toBe(true);
  });
  it('is never live unless running', () => {
    expect(isLiveNow(t('draft', '2026-12-16T22:00:00Z'), now)).toBe(false);
    expect(isLiveNow(t('complete', '2026-12-16T22:00:00Z'), now)).toBe(false);
  });
});
