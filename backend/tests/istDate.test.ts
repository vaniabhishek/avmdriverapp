import { describe, expect, it } from 'vitest';
import { toIstParts } from '../src/shared/utils/istDate.js';

describe('IST date utilities', () => {
  it('converts UTC timestamp across midnight into DD-MM-YYYY IST', () => {
    // 2026-11-28 19:00:00 UTC == 2026-11-29 00:30:00 IST
    const utcDate = new Date('2026-11-28T19:00:00.000Z');
    const ist = toIstParts(utcDate);

    expect(ist.isoDate).toBe('2026-11-29');
    expect(ist.displayDate).toBe('29-11-2026');
    expect(ist.displayTime).toBe('12:30 AM');
    expect(ist.compactDate).toBe('20261129');
  });

  it('formats afternoon IST time properly', () => {
    // 2026-11-28 08:00:00 UTC == 2026-11-28 13:30:00 IST
    const utcDate = new Date('2026-11-28T08:00:00.000Z');
    const ist = toIstParts(utcDate);

    expect(ist.displayDate).toBe('28-11-2026');
    expect(ist.displayTime).toBe('01:30 PM');
  });
});
