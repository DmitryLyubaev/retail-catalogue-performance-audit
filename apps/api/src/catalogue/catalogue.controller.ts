import { Controller, Get, Inject, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { parseProductQuery, serializeProductPage, type RawQuery } from '@rcpa/shared';
import { resolveRequestId, Timings } from '../timing/request-context';
import { CatalogueRepository } from './catalogue.repository';

@Controller('api')
export class CatalogueController {
  constructor(@Inject(CatalogueRepository) private readonly repository: CatalogueRepository) {}

  @Get('health')
  health(@Res() res: Response): void {
    res.type('application/json').send('{"ok":true}');
  }

  @Get('products')
  async products(@Req() req: Request, @Res() res: Response): Promise<void> {
    const timings = new Timings();
    const requestId = resolveRequestId(req.headers['x-request-id']);
    res.setHeader('x-request-id', requestId);
    res.setHeader('Cache-Control', 'no-store');
    res.type('application/json');

    const parsed = parseProductQuery(req.query as RawQuery);
    if (!parsed.ok) {
      res.status(400).send(JSON.stringify({ error: parsed.error }));
      return;
    }

    const page = await this.repository.findPage(parsed.query, requestId, timings);
    const t = performance.now();
    const body = serializeProductPage(page);
    timings.serialize = performance.now() - t;
    res.setHeader('Server-Timing', timings.header());
    res.send(body);
  }
}
