import http from 'node:http';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { AppStorage } from './storage';

const DEFAULT_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36';

export function isPrivateOrLoopbackHost(hostname: string): boolean {
  const h = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!h || h === 'localhost' || h === '0.0.0.0' || h === '::1') return true;
  if (h.startsWith('fc') || h.startsWith('fd') || h.startsWith('fe80:')) return true;
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  if (ipv4) {
    const a = Number(ipv4[1]);
    const b = Number(ipv4[2]);
    if (a === 127 || a === 10 || a === 0) return true;
    if (a === 192 && b === 168) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
  }
  return false;
}

export function rewriteM3u8Manifest(
  manifest: string,
  baseUrl: string,
  proxyOrigin: string,
  token: string,
  referer?: string,
  ua?: string,
): string {
  const wrapUrl = (rawUri: string): string => {
    const trimmed = rawUri.trim();
    if (!trimmed) return trimmed;
    let abs: string;
    try {
      abs = new URL(trimmed, baseUrl).href;
    } catch {
      return trimmed;
    }
    const qp = new URLSearchParams({ token, url: abs });
    if (referer) qp.set('referer', referer);
    if (ua) qp.set('ua', ua);
    return `${proxyOrigin}/stream?${qp.toString()}`;
  };

  return manifest
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;
      if (trimmed.startsWith('#')) {
        return line.replace(/URI="([^"]+)"/gi, (_m, uri: string) => `URI="${wrapUrl(uri)}"`);
      }
      return wrapUrl(trimmed);
    })
    .join('\n');
}

export class MediaProxyServer {
  private server: http.Server | null = null;
  public port = 0;
  public readonly token = crypto.randomBytes(16).toString('hex');

  constructor(private storage: AppStorage) {}

  public getOrigin(): string {
    return `http://127.0.0.1:${this.port}`;
  }

  public getInfo(): { port: number; token: string; origin: string } {
    return { port: this.port, token: this.token, origin: this.getOrigin() };
  }

  public buildStreamUrl(targetUrl: string, headers?: Record<string, string>): string {
    const qp = new URLSearchParams({ token: this.token, url: targetUrl });
    if (headers?.Referer) qp.set('referer', headers.Referer);
    if (headers?.['User-Agent']) qp.set('ua', headers['User-Agent']);
    return `${this.getOrigin()}/stream?${qp.toString()}`;
  }

  public buildLocalUrl(downloadId: string): string {
    const qp = new URLSearchParams({ token: this.token, id: downloadId });
    return `${this.getOrigin()}/local?${qp.toString()}`;
  }

  public async start(): Promise<void> {
    if (this.server) return;
    this.server = http.createServer((req, res) => {
      void this.handleRequest(req, res);
    });

    await new Promise<void>((resolve, reject) => {
      this.server!.once('error', reject);
      this.server!.listen(0, '127.0.0.1', () => {
        const addr = this.server!.address();
        if (addr && typeof addr === 'object') {
          this.port = addr.port;
        }
        resolve();
      });
    });
  }

  public stop(): void {
    this.server?.close();
    this.server = null;
  }

  private setCors(res: http.ServerResponse): void {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Range, Content-Type');
  }

  private async handleRequest(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    this.setCors(res);
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const reqUrl = new URL(req.url || '/', this.getOrigin());
    const token = reqUrl.searchParams.get('token');
    if (token !== this.token) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }

    if (reqUrl.pathname === '/local') {
      this.handleLocal(req, res, reqUrl.searchParams.get('id') || '');
      return;
    }

    if (reqUrl.pathname !== '/stream') {
      res.writeHead(404);
      res.end('Not Found');
      return;
    }

    const target = reqUrl.searchParams.get('url');
    let parsedTarget: URL;
    try {
      parsedTarget = new URL(target || '');
    } catch {
      res.writeHead(403);
      res.end('Forbidden URL');
      return;
    }
    if (
      (parsedTarget.protocol !== 'http:' && parsedTarget.protocol !== 'https:') ||
      isPrivateOrLoopbackHost(parsedTarget.hostname)
    ) {
      res.writeHead(403);
      res.end('Blocked host or protocol');
      return;
    }

    req.on('error', () => {});
    res.on('error', () => {});

    const referer = reqUrl.searchParams.get('referer') || undefined;
    const ua = reqUrl.searchParams.get('ua') || DEFAULT_UA;
    const headers: Record<string, string> = { 'User-Agent': ua };
    if (referer) headers['Referer'] = referer;
    if (req.headers.range) headers['Range'] = String(req.headers.range);

    try {
      const upstream = await fetch(parsedTarget.href, {
        method: req.method === 'HEAD' ? 'HEAD' : 'GET',
        headers,
      });

      const contentType = upstream.headers.get('content-type') || '';
      const isM3u8 =
        contentType.toLowerCase().includes('mpegurl') ||
        new URL(upstream.url || parsedTarget.href).pathname.toLowerCase().endsWith('.m3u8');

      if (isM3u8 && upstream.ok) {
        const text = await upstream.text();
        const rewritten = rewriteM3u8Manifest(
          text,
          upstream.url || parsedTarget.href,
          this.getOrigin(),
          this.token,
          referer,
          ua,
        );
        res.writeHead(200, {
          'Content-Type': 'application/vnd.apple.mpegurl; charset=utf-8',
          'Cache-Control': 'no-cache',
        });
        res.end(rewritten);
        return;
      }

      const outHeaders: Record<string, string> = {};
      for (const h of ['content-type', 'content-length', 'content-range', 'accept-ranges', 'cache-control']) {
        const v = upstream.headers.get(h);
        if (v) outHeaders[h] = v;
      }
      res.writeHead(upstream.status, outHeaders);

      if (req.method === 'HEAD' || !upstream.body) {
        res.end();
        return;
      }

      const nodeStream = Readable.fromWeb(upstream.body as unknown as import('node:stream/web').ReadableStream);
      nodeStream.on('error', () => {
        if (!res.writableEnded) res.end();
      });
      req.on('close', () => {
        nodeStream.destroy();
      });
      nodeStream.pipe(res);
    } catch (err) {
      if (!res.headersSent) {
        res.writeHead(502);
        res.end(err instanceof Error ? err.message : 'Proxy error');
      }
    }
  }

  private handleLocal(req: http.IncomingMessage, res: http.ServerResponse, id: string): void {
    const entry = this.storage.downloads.find((d) => d.id === id);
    if (!entry || !entry.filePath || !fs.existsSync(entry.filePath)) {
      res.writeHead(404);
      res.end('File not found');
      return;
    }

    const stat = fs.statSync(entry.filePath);
    const total = stat.size;
    const ext = entry.filePath.toLowerCase().endsWith('.ts') ? 'video/mp2t' : 'video/mp4';
    const range = req.headers.range;

    if (range) {
      const m = /bytes=(\d+)-(\d*)/.exec(range);
      if (m) {
        const start = parseInt(m[1], 10);
        const end = m[2] ? parseInt(m[2], 10) : total - 1;
        const clampedEnd = Math.min(end, total - 1);
        res.writeHead(206, {
          'Content-Range': `bytes ${start}-${clampedEnd}/${total}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': String(clampedEnd - start + 1),
          'Content-Type': ext,
        });
        fs.createReadStream(entry.filePath, { start, end: clampedEnd }).pipe(res);
        return;
      }
    }

    res.writeHead(200, {
      'Content-Length': String(total),
      'Accept-Ranges': 'bytes',
      'Content-Type': ext,
    });
    fs.createReadStream(entry.filePath).pipe(res);
  }
}
