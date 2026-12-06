import { describe, expect, it } from 'vitest';
import { summarize } from '@rcpa/shared';

describe('summarize (nearest-rank percentiles)', () => {
  it('computes n, p50, p95, min and max for 1..20', () => {
    const values = Array.from({ length: 20 }, (_, i) => 20 - i); // unsorted input
    expect(summarize(values)).toEqual({ n: 20, p50: 10, p95: 19, min: 1, max: 20 });
  });

  it('takes the second-highest value as p95 when n is 30', () => {
    const values = Array.from({ length: 30 }, (_, i) => i + 1);
    expect(summarize(values).p95).toBe(29);
  });

  it('handles a single value', () => {
    expect(summarize([7.5])).toEqual({ n: 1, p50: 7.5, p95: 7.5, min: 7.5, max: 7.5 });
  });

  it('throws on an empty sample', () => {
    expect(() => summarize([])).toThrow();
  });
});
