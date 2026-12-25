import { AppStorage } from './storage';

export const DEFAULT_USER_AGENT =
  'AnixartApp/10.0-26090418 (Android 14; SDK 34; x86_64; OnePlus NE2210; ru)';

export const KNOWN_MIRRORS = [
  'https://api-s.anixsekai.com',
  'https://api.anixsekai.com',
  'https://api.anixart.tv',
];

export interface AnixRequestPayload {
  method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  path: string;
  query?: Record<string, string | number | boolean | undefined | null>;
  body?: unknown;
  bodyType?: 'json' | 'form';
  apiVersion?: string;
  tokenOverride?: string | null;
  noAuth?: boolean;
  timeoutMs?: number;
}

export interface MirrorStatus {
  url: string;
  ok: boolean;
  latencyMs: number;
  status?: number;
  error?: string;
}

export class AnixartService {
  constructor(private storage: AppStorage) {}

  public getBaseUrl(): string {
    const raw = (this.storage.settings.apiMirrorUrl || KNOWN_MIRRORS[0]).trim().replace(/\/+$/, '');
    return raw.startsWith('http') ? raw : `https://${raw}`;
  }

  public async request<T = unknown>(req: AnixRequestPayload): Promise<T> {
    const cleanPath = req.path.replace(/^\/+/, '');
    const url = new URL(`${this.getBaseUrl()}/${cleanPath}`);

    if (req.query) {
      for (const [k, v] of Object.entries(req.query)) {
        if (v === undefined || v === null || v === '') continue;
        url.searchParams.set(k, String(v));
      }
    }

    if (!req.noAuth) {
      const token = req.tokenOverride !== undefined ? req.tokenOverride : this.storage.getActiveToken();
      if (token) {
        url.searchParams.set('token', token);
      }
    }

    const headers: Record<string, string> = {
      'User-Agent': DEFAULT_USER_AGENT,
      'API-Version': req.apiVersion || 'v2',
    };

    let body: BodyInit | undefined;
    if (req.body !== undefined && req.body !== null && req.method !== 'GET') {
      if (req.bodyType === 'form' && typeof req.body === 'object') {
        const params = new URLSearchParams();
        for (const [k, v] of Object.entries(req.body as Record<string, unknown>)) {
          if (v === undefined || v === null) continue;
          params.set(k, String(v));
        }
        headers['Content-Type'] = 'application/x-www-form-urlencoded';
        body = params.toString();
      } else {
        headers['Content-Type'] = 'application/json';
        body = JSON.stringify(req.body);
      }
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), req.timeoutMs ?? 15000);

    try {
      const response = await fetch(url.toString(), {
        method: req.method,
        headers,
        body,
        signal: controller.signal,
      });

      const text = await response.text();
      if (!text.trim()) {
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        }
        return { code: 0 } as T;
      }

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${text.slice(0, 200)}`);
      }

      try {
        return JSON.parse(text) as T;
      } catch {
        throw new Error(`Invalid JSON from API (${response.status}): ${text.slice(0, 120)}`);
      }
    } finally {
      clearTimeout(timer);
    }
  }

  public async checkMirrors(): Promise<MirrorStatus[]> {
    const candidates = Array.from(new Set([this.getBaseUrl(), ...KNOWN_MIRRORS]));
    const results = await Promise.all(
      candidates.map(async (url): Promise<MirrorStatus> => {
        const started = Date.now();
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5000);
        try {
          const r = await fetch(`${url}/filter/0`, {
            method: 'POST',
            headers: {
              'User-Agent': DEFAULT_USER_AGENT,
              'API-Version': 'v2',
              'Content-Type': 'application/json',
            },
            body: '{}',
            signal: controller.signal,
          });
          return {
            url,
            ok: r.ok,
            status: r.status,
            latencyMs: Date.now() - started,
          };
        } catch (err) {
          return {
            url,
            ok: false,
            latencyMs: Date.now() - started,
            error: err instanceof Error ? err.message : String(err),
          };
        } finally {
          clearTimeout(timer);
        }
      }),
    );
    return results;
  }
}
