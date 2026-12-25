import crypto from 'node:crypto';

export interface VideoQualityItem {
  quality: string;
  src: string;
  type: 'hls' | 'mp4' | 'unknown';
}

export interface ParsedVideoResult {
  sourceName: string;
  qualities: VideoQualityItem[];
  headers: Record<string, string>;
  iframeFallback?: string;
  opening?: { start: number; stop: number } | null;
  ending?: { start: number; stop: number } | null;
}

const DESKTOP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36';

export function decodeKodikRot18Base64(encoded: string): string {
  const trimmed = encoded.trim();
  if (!trimmed) return '';
  if (/^(?:https?:)?\/\//i.test(trimmed) || trimmed.startsWith('/')) {
    return trimmed.startsWith('//') ? `https:${trimmed}` : trimmed;
  }
  const rotated = trimmed.replace(/[a-zA-Z]/g, (letter) => {
    const offset = letter <= 'Z' ? 65 : 97;
    return String.fromCharCode(((letter.charCodeAt(0) - offset + 18) % 26) + offset);
  });
  const decoded = Buffer.from(rotated, 'base64').toString('utf8');
  return decoded.startsWith('//') ? `https:${decoded}` : decoded;
}

export function extractSibnetSource(html: string): string | null {
  const match = /\bsrc\s*:\s*(?:"([^"]+)"|'([^']+)')/i.exec(html);
  return match?.[1] ?? match?.[2] ?? null;
}

export function detectStreamType(url: string, mime?: string): 'hls' | 'mp4' | 'unknown' {
  const m = (mime || '').split(';')[0].trim().toLowerCase();
  if (m === 'hls' || m.endsWith('mpegurl')) return 'hls';
  if (m === 'mp4' || m.startsWith('video/')) return 'mp4';
  try {
    const pathname = new URL(url).pathname.toLowerCase();
    if (pathname.endsWith('.m3u8')) return 'hls';
    if (/\.(mp4|m4v|webm|mov)$/.test(pathname)) return 'mp4';
  } catch {
    if (url.includes('.m3u8')) return 'hls';
    if (url.includes('.mp4')) return 'mp4';
  }
  return 'unknown';
}

function normalizeUrl(raw: string, base?: string): string {
  const s = raw.trim();
  if (s.startsWith('//')) return `https:${s}`;
  if (s.startsWith('http://') || s.startsWith('https://')) return s;
  if (base) return new URL(s, base).href;
  return s;
}

function sortQualities(items: VideoQualityItem[]): VideoQualityItem[] {
  const score = (q: string) => {
    const n = parseInt(q.replace(/\D/g, ''), 10);
    return Number.isFinite(n) ? n : 0;
  };
  return [...items].sort((a, b) => score(b.quality) - score(a.quality));
}

function decodeHtmlEntities(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#\d+|quot|apos|amp|lt|gt);/gi, (entity, name: string) => {
    const n = name.toLowerCase();
    if (n.startsWith('#')) {
      const cp = n.startsWith('#x') ? parseInt(n.slice(2), 16) : parseInt(n.slice(1), 10);
      return cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : entity;
    }
    switch (n) {
      case 'quot': return '"';
      case 'apos': return "'";
      case 'amp': return '&';
      case 'lt': return '<';
      case 'gt': return '>';
      default: return entity;
    }
  });
}

async function fetchWithTimeout(url: string, init: RequestInit = {}, timeoutMs = 10000): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      headers: {
        'User-Agent': DESKTOP_UA,
        ...(init.headers ?? {}),
      },
      signal: ctrl.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

async function parseHlsMasterVariants(
  masterUrl: string,
  headers: Record<string, string>,
): Promise<VideoQualityItem[]> {
  try {
    const resp = await fetchWithTimeout(masterUrl, { headers });
    if (!resp.ok) return [{ quality: 'auto', src: masterUrl, type: 'hls' }];
    const text = await resp.text();
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const items: VideoQualityItem[] = [];
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].startsWith('#EXT-X-STREAM-INF')) {
        const resMatch = /RESOLUTION=\d+x(\d+)/i.exec(lines[i]);
        const next = lines[i + 1];
        if (next && !next.startsWith('#')) {
          const abs = normalizeUrl(next, resp.url || masterUrl);
          const q = resMatch?.[1] || 'auto';
          if (!items.some((x) => x.quality === q)) {
            items.push({ quality: q, src: abs, type: 'hls' });
          }
        }
      }
    }
    if (items.length) return sortQualities(items);
  } catch {
    // Fall back to master URL
  }
  return [{ quality: 'auto', src: masterUrl, type: 'hls' }];
}

async function parseKodik(link: string): Promise<ParsedVideoResult | null> {
  const pageUrl = normalizeUrl(link);
  const pageResp = await fetchWithTimeout(pageUrl);
  if (!pageResp.ok) return null;
  const html = await pageResp.text();
  const finalPageUrl = pageResp.url || pageUrl;
  const origin = new URL(finalPageUrl).origin;

  const hash = /\w+\.hash\s*=\s*'([^']*)'/i.exec(html)?.[1];
  const id = /\w+\.id\s*=\s*'([^']*)'/i.exec(html)?.[1];
  const type = /\w+\.type\s*=\s*'([^']*)'/i.exec(html)?.[1];
  if (!hash || !id || !type) return null;

  const rawParams = /var\s+urlParams\s*=\s*'(.*?)';/s.exec(html)?.[1];
  let params: Record<string, unknown> = {};
  if (rawParams) {
    try {
      params = JSON.parse(rawParams) as Record<string, unknown>;
    } catch {
      params = {};
    }
  }

  let endpointPath = '/ftor';
  const scriptPath = /\bsrc\s*=\s*["']([^"']*\/assets\/js\/app\.player_single\.[^"']+\.js(?:\?[^"']*)?)["']/i.exec(html)?.[1];
  if (scriptPath) {
    try {
      const jsResp = await fetchWithTimeout(normalizeUrl(scriptPath, finalPageUrl));
      if (jsResp.ok) {
        const js = await jsResp.text();
        const encodedPath = /url\s*:\s*atob\(\s*["']([^"']+)["']\s*\)/i.exec(js)?.[1];
        if (encodedPath) {
          endpointPath = Buffer.from(encodedPath, 'base64').toString('utf8');
        }
      }
    } catch {
      // Fallback to /ftor
    }
  }

  const endpoint = new URL(endpointPath, origin);
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || typeof value === 'object') continue;
    endpoint.searchParams.set(key, String(value));
  }
  endpoint.searchParams.set('type', type);
  endpoint.searchParams.set('hash', hash);
  endpoint.searchParams.set('id', id);

  let data: { links?: Record<string, Array<{ src: string; type?: string }>> } | null = null;
  for (const pathCandidate of [endpointPath, '/ftor', '/video-links']) {
    try {
      const ep = new URL(endpoint.toString());
      ep.pathname = pathCandidate;
      const resp = await fetchWithTimeout(ep.toString(), {
        headers: { Referer: finalPageUrl, Origin: origin },
      });
      if (!resp.ok) continue;
      const json = (await resp.json()) as { links?: Record<string, Array<{ src: string; type?: string }>> };
      if (json && json.links && typeof json.links === 'object') {
        data = json;
        break;
      }
    } catch {
      // Try next endpoint candidate
    }
  }

  if (!data?.links) return null;

  const qualities: VideoQualityItem[] = [];
  for (const [quality, sources] of Object.entries(data.links)) {
    if (!Array.isArray(sources)) continue;
    const first = sources.find((s) => typeof s?.src === 'string' && s.src.trim().length > 0);
    if (!first) continue;
    const decoded = decodeKodikRot18Base64(first.src);
    if (!decoded) continue;
    const abs = normalizeUrl(decoded, finalPageUrl);
    qualities.push({
      quality,
      src: abs,
      type: detectStreamType(abs, first.type),
    });
  }

  if (!qualities.length) return null;
  return {
    sourceName: 'Kodik',
    qualities: sortQualities(qualities),
    headers: { Referer: `${origin}/`, 'User-Agent': DESKTOP_UA },
    iframeFallback: finalPageUrl,
  };
}

async function parseSibnet(link: string): Promise<ParsedVideoResult | null> {
  const pageUrl = normalizeUrl(link);
  const pageResp = await fetchWithTimeout(pageUrl);
  if (!pageResp.ok) return null;
  const html = await pageResp.text();
  const finalPageUrl = pageResp.url || pageUrl;
  const rawSrc = extractSibnetSource(html);
  if (!rawSrc) return null;

  const sourceUrl = normalizeUrl(rawSrc, finalPageUrl);
  const resp = await fetchWithTimeout(sourceUrl, {
    redirect: 'manual',
    headers: { Referer: finalPageUrl, 'User-Agent': DESKTOP_UA },
  });
  let finalUrl = sourceUrl;
  const location = resp.headers.get('location');
  if (location) {
    finalUrl = normalizeUrl(location, sourceUrl);
  }
  await resp.body?.cancel().catch(() => {});

  return {
    sourceName: 'Sibnet',
    qualities: [{ quality: 'auto', src: finalUrl, type: 'mp4' }],
    headers: { Referer: 'https://video.sibnet.ru/', 'User-Agent': DESKTOP_UA },
    iframeFallback: finalPageUrl,
  };
}

async function parseAniLibria(link: string): Promise<ParsedVideoResult | null> {
  const normalized = normalizeUrl(link);
  const streamType = detectStreamType(normalized);
  if (streamType === 'hls' || streamType === 'mp4') {
    return {
      sourceName: 'AniLibria',
      qualities: [{ quality: 'auto', src: normalized, type: streamType }],
      headers: { 'User-Agent': DESKTOP_UA },
    };
  }

  const parsedUrl = new URL(normalized);
  const idFromQuery = parsedUrl.searchParams.get('id');
  const epFromQuery = parsedUrl.searchParams.get('ep');
  const idFromPath = /\/releases\/(\d+)/.exec(parsedUrl.pathname)?.[1];
  const releaseId = idFromQuery && /^\d+$/.test(idFromQuery) ? idFromQuery : idFromPath;
  if (!releaseId) return null;

  const epNum = epFromQuery && /^\d+$/.test(epFromQuery) ? Number(epFromQuery) : null;
  const endpoint = `https://aniliberty.top/api/v1/anime/releases/${releaseId}`;
  const epResp = await fetchWithTimeout(endpoint);
  if (!epResp.ok) return null;
  const data = (await epResp.json()) as {
    episodes?: Array<{
      ordinal?: number;
      hls_1080?: string | null;
      hls_720?: string | null;
      hls_480?: string | null;
      opening?: { start?: number | null; stop?: number | null };
      ending?: { start?: number | null; stop?: number | null };
    }>;
  };
  if (!Array.isArray(data?.episodes) || !data.episodes.length) return null;
  const ep = (epNum ? data.episodes.find((e) => e.ordinal === epNum) : null) ?? data.episodes[0];
  if (!ep) return null;

  const qualities: VideoQualityItem[] = [];
  if (ep.hls_1080) qualities.push({ quality: '1080', src: normalizeUrl(ep.hls_1080, endpoint), type: 'hls' });
  if (ep.hls_720) qualities.push({ quality: '720', src: normalizeUrl(ep.hls_720, endpoint), type: 'hls' });
  if (ep.hls_480) qualities.push({ quality: '480', src: normalizeUrl(ep.hls_480, endpoint), type: 'hls' });
  if (!qualities.length) return null;

  const opening =
    typeof ep.opening?.start === 'number' && typeof ep.opening?.stop === 'number' && ep.opening.stop > ep.opening.start
      ? { start: ep.opening.start, stop: ep.opening.stop }
      : null;
  const ending =
    typeof ep.ending?.start === 'number' && typeof ep.ending?.stop === 'number' && ep.ending.stop > ep.ending.start
      ? { start: ep.ending.start, stop: ep.ending.stop }
      : null;

  return {
    sourceName: 'AniLibria',
    qualities: sortQualities(qualities),
    headers: { 'User-Agent': DESKTOP_UA },
    iframeFallback: normalized,
    opening,
    ending,
  };
}

async function parseRutube(link: string): Promise<ParsedVideoResult | null> {
  const url = new URL(normalizeUrl(link));
  const videoId = /^\/play\/embed\/([\w-]+)\/?$/.exec(url.pathname)?.[1];
  if (!videoId) return null;
  const resp = await fetchWithTimeout(
    `https://rutube.ru/api/play/options/${videoId}/?no_404=true&referer&pver=v2`,
  );
  if (!resp.ok) return null;
  const body = (await resp.json()) as { video_balancer?: { default?: string } };
  const balancerUrl = body?.video_balancer?.default;
  if (!balancerUrl) return null;
  const headers = { 'User-Agent': DESKTOP_UA };
  const qualities = await parseHlsMasterVariants(normalizeUrl(balancerUrl, resp.url || url.href), headers);
  return { sourceName: 'RuTube', qualities, headers, iframeFallback: url.href };
}

async function parseVkVideo(link: string): Promise<ParsedVideoResult | null> {
  const url = new URL(normalizeUrl(link));
  const oid = url.searchParams.get('oid');
  const id = url.searchParams.get('id');
  const hash = url.searchParams.get('hash');
  if (!oid || !/^-?\d+$/.test(oid) || !id || !/^\d+$/.test(id) || !hash) return null;

  const iosUa = 'com.vk.vkvideo.prod/822 (iPhone, iOS 16.7.7, iPhone10,4, Scale/2.0) SAK/1.119';
  const deviceId = crypto.randomUUID();
  const headers = { 'User-Agent': iosUa };
  const tokenUrl = new URL('https://oauth.vk.com/oauth/get_anonym_token');
  tokenUrl.search = new URLSearchParams({
    client_id: '51552953',
    client_secret: 'qgr0yWwXCrsxA1jnRtRX',
    device_id: deviceId,
  }).toString();
  const tokenResp = await fetchWithTimeout(tokenUrl.href, { headers });
  if (!tokenResp.ok) return null;
  const tokenBody = (await tokenResp.json()) as { token?: string; error?: unknown };
  if (!tokenBody?.token || tokenBody.error) return null;

  const videoResp = await fetchWithTimeout('https://api.vk.com/method/video.get', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      anonymous_token: tokenBody.token,
      device_id: deviceId,
      lang: 'en',
      v: '5.244',
      videos: `${oid}_${id}_${hash}`,
    }).toString(),
  });
  if (!videoResp.ok) return null;
  const videoBody = (await videoResp.json()) as {
    response?: { items?: Array<{ files?: { hls?: string } }> };
  };
  const hls = videoBody?.response?.items?.[0]?.files?.hls;
  if (!hls) return null;
  const qualities = await parseHlsMasterVariants(normalizeUrl(hls), headers);
  return { sourceName: 'VK Video', qualities, headers, iframeFallback: url.href };
}

async function parseOk(link: string): Promise<ParsedVideoResult | null> {
  const okUa = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/96.0.4664.45 Safari/537.36';
  const headers = { 'User-Agent': okUa };
  const pageUrl = normalizeUrl(link);
  const pageResp = await fetchWithTimeout(pageUrl, { headers });
  if (!pageResp.ok) return null;
  const html = await pageResp.text();
  const match = /\bdata-options\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(html);
  const rawAttr = match?.[1] ?? match?.[2];
  if (!rawAttr) return null;

  const data = JSON.parse(decodeHtmlEntities(rawAttr)) as { flashvars?: { metadata?: string | Record<string, unknown> } };
  const rawMeta = data?.flashvars?.metadata;
  const meta = (typeof rawMeta === 'string' ? JSON.parse(rawMeta) : rawMeta) as {
    provider?: string;
    isLive?: boolean;
    hlsManifestUrl?: string;
  } | null;
  if (!meta || meta.provider !== 'UPLOADED_ODKL' || meta.isLive || !meta.hlsManifestUrl) return null;
  const qualities = await parseHlsMasterVariants(normalizeUrl(meta.hlsManifestUrl, pageResp.url || pageUrl), headers);
  return { sourceName: 'OK.ru', qualities, headers, iframeFallback: pageResp.url || pageUrl };
}

async function parseDirectOrIframe(link: string, sourceName: string): Promise<ParsedVideoResult> {
  const normalized = normalizeUrl(link);
  const type = detectStreamType(normalized);
  if (type === 'hls' || type === 'mp4') {
    return {
      sourceName,
      qualities: [{ quality: 'auto', src: normalized, type }],
      headers: { 'User-Agent': DESKTOP_UA },
    };
  }
  return {
    sourceName,
    qualities: [],
    headers: { 'User-Agent': DESKTOP_UA },
    iframeFallback: normalized,
  };
}

export async function parseEpisodeVideo(
  url: string,
  sourceName = 'Unknown',
): Promise<ParsedVideoResult> {
  const normalized = normalizeUrl(url);
  const lowerUrl = normalized.toLowerCase();
  const lowerSource = sourceName.toLowerCase();

  try {
    if (lowerUrl.includes('kodik') || lowerSource.includes('kodik')) {
      const res = await parseKodik(normalized);
      if (res) return res;
    } else if (lowerUrl.includes('sibnet') || lowerSource.includes('sibnet')) {
      const res = await parseSibnet(normalized);
      if (res) return res;
    } else if (
      lowerUrl.includes('libria') ||
      lowerUrl.includes('aniliberty') ||
      lowerSource.includes('libria') ||
      lowerSource.includes('liberty')
    ) {
      const res = await parseAniLibria(normalized);
      if (res) return res;
    } else if (lowerUrl.includes('rutube.ru') || lowerSource.includes('rutube')) {
      const res = await parseRutube(normalized);
      if (res) return res;
    } else if (lowerUrl.includes('vk.com') || lowerUrl.includes('vkvideo') || lowerSource.includes('vk')) {
      const res = await parseVkVideo(normalized);
      if (res) return res;
    } else if (lowerUrl.includes('ok.ru') || lowerSource.includes('ok')) {
      const res = await parseOk(normalized);
      if (res) return res;
    }
  } catch (err) {
    console.warn(`[MediaParser] Failed to parse ${sourceName} (${normalized}):`, err);
  }

  return parseDirectOrIframe(normalized, sourceName);
}
