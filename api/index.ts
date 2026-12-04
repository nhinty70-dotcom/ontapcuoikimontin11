import type { Request, Response } from 'express';
import app from '../server/app.ts';

export default function handler(req: Request, res: Response) {
  const rawUrl = req.url || '/';
  if (rawUrl.startsWith('/api/index')) {
    const parsed = new URL(rawUrl, 'http://localhost');
    const route = parsed.searchParams.get('__route') || '';
    parsed.searchParams.delete('__route');
    const qs = parsed.searchParams.toString();
    req.url = `/api/${route}${qs ? `?${qs}` : ''}`;
  } else if (rawUrl.includes('__route=')) {
    const parsed = new URL(rawUrl, 'http://localhost');
    parsed.searchParams.delete('__route');
    const qs = parsed.searchParams.toString();
    req.url = `${parsed.pathname}${qs ? `?${qs}` : ''}`;
  }
  return app(req, res);
}
