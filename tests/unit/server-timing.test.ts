import { describe, expect, it } from 'vitest';
import { auditedPath, parseServerTiming } from '@rcpa/shared';

describe('parseServerTiming', () => {
  it('reads name and dur pairs', () => {
    expect(parseServerTiming('db-count;dur=1.5, total;dur=3')).toEqual({ 'db-count': 1.5, total: 3 });
  });

  it('returns an empty record for a missing header', () => {
    expect(parseServerTiming(null)).toEqual({});
  });

  it('ignores entries without a duration', () => {
    expect(parseServerTiming('cache, db;dur=2.25;desc="x"')).toEqual({ db: 2.25 });
  });
});

describe('auditedPath', () => {
  it('builds the audited deep link', () => {
    expect(auditedPath('large')).toBe('/?catalogue=large&category=footwear&availability=in_stock&page=3');
  });
});
