import { describe, expect, it } from 'vitest';
import { withClient } from '../../scripts/lib/db.ts';

describe('database container', () => {
  it('reaches both catalogue databases', async () => {
    for (const c of ['large', 'small'] as const) {
      const r = await withClient(c, (q) => q.query<{ d: string }>('select current_database() as d'));
      expect(r.rows[0].d).toBe(`catalogue_${c}`);
    }
  });
});
