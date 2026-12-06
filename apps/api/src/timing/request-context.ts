import { randomUUID } from 'node:crypto';

const REQUEST_ID = /^[A-Za-z0-9-]{1,64}$/;

/** Uses the caller's x-request-id only if it is safe to embed in a SQL comment. */
export function resolveRequestId(header: string | string[] | undefined): string {
  return typeof header === 'string' && REQUEST_ID.test(header) ? header : randomUUID();
}

/** Per-request phase timings, reported in the Server-Timing header. */
export class Timings {
  readonly start = performance.now();
  dbCount = 0;
  dbPage = 0;
  serialize = 0;

  async measure<T>(phase: 'dbCount' | 'dbPage', fn: () => Promise<T>): Promise<T> {
    const t = performance.now();
    try {
      return await fn();
    } finally {
      this[phase] = performance.now() - t;
    }
  }

  header(): string {
    const total = performance.now() - this.start;
    const f = (n: number) => n.toFixed(3);
    return `db-count;dur=${f(this.dbCount)}, db-page;dur=${f(this.dbPage)}, serialize;dur=${f(this.serialize)}, total;dur=${f(total)}`;
  }
}
