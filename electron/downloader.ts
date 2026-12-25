import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { AppStorage, DownloadEntry } from './storage';
import { parseEpisodeVideo } from './mediaParsers';

export interface EnqueueDownloadInput {
  releaseId: number;
  releaseTitle: string;
  releaseImage: string;
  typeName: string;
  sourceName: string;
  position: number;
  episodeName: string;
  url: string;
  preferredQuality?: string;
}

const DESKTOP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36';

function sanitizeName(s: string): string {
  return s.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/\s+/g, ' ').trim().slice(0, 80);
}

function closeWriteStream(ws: fs.WriteStream): Promise<void> {
  return new Promise((resolve, reject) => {
    if (ws.closed) {
      resolve();
      return;
    }
    ws.once('finish', () => resolve());
    ws.once('error', reject);
    ws.end();
  });
}

export class DownloadManager {
  private abortControllers = new Map<string, AbortController>();
  private onUpdate: ((list: DownloadEntry[]) => void) | null = null;
  private ffmpegAvailable: boolean | null = null;

  constructor(private storage: AppStorage) {}

  public setOnUpdate(cb: (list: DownloadEntry[]) => void): void {
    this.onUpdate = cb;
  }

  private emit(): void {
    this.storage.saveDownloads(this.storage.downloads);
    this.onUpdate?.(this.storage.downloads);
  }

  private async hasFfmpeg(): Promise<boolean> {
    if (this.ffmpegAvailable !== null) return this.ffmpegAvailable;
    return new Promise((resolve) => {
      execFile('ffmpeg', ['-version'], (err) => {
        this.ffmpegAvailable = !err;
        resolve(!err);
      });
    });
  }

  public list(): DownloadEntry[] {
    return this.storage.downloads;
  }

  public enqueue(input: EnqueueDownloadInput): DownloadEntry {
    const id = crypto.randomUUID();
    const entry: DownloadEntry = {
      id,
      releaseId: input.releaseId,
      releaseTitle: input.releaseTitle,
      releaseImage: input.releaseImage,
      typeName: input.typeName,
      sourceName: input.sourceName,
      position: input.position,
      episodeName: input.episodeName,
      url: input.url,
      quality: input.preferredQuality || 'auto',
      filePath: '',
      status: 'queued',
      percent: 0,
      downloadedBytes: 0,
      totalBytes: 0,
      speedBps: 0,
      createdAt: Date.now(),
    };
    this.storage.downloads = [entry, ...this.storage.downloads];
    this.emit();
    void this.runDownload(id);
    return entry;
  }

  public cancel(id: string): void {
    const ctrl = this.abortControllers.get(id);
    ctrl?.abort();
    this.abortControllers.delete(id);
    const entry = this.storage.downloads.find((d) => d.id === id);
    if (entry && entry.status !== 'completed') {
      entry.status = 'cancelled';
      entry.speedBps = 0;
      this.emit();
    }
  }

  public retry(id: string): void {
    const entry = this.storage.downloads.find((d) => d.id === id);
    if (!entry) return;
    entry.status = 'queued';
    entry.error = undefined;
    entry.percent = 0;
    entry.downloadedBytes = 0;
    this.emit();
    void this.runDownload(id);
  }

  public remove(id: string, deleteFile = true): void {
    this.cancel(id);
    const entry = this.storage.downloads.find((d) => d.id === id);
    if (deleteFile && entry?.filePath && fs.existsSync(entry.filePath)) {
      try {
        fs.unlinkSync(entry.filePath);
      } catch {
        // Ignore cleanup failure
      }
    }
    this.storage.downloads = this.storage.downloads.filter((d) => d.id !== id);
    this.emit();
  }

  private async runDownload(id: string): Promise<void> {
    const entry = this.storage.downloads.find((d) => d.id === id);
    if (!entry) return;

    const ctrl = new AbortController();
    this.abortControllers.set(id, ctrl);

    entry.status = 'downloading';
    entry.error = undefined;
    this.emit();

    try {
      const parsed = await parseEpisodeVideo(entry.url, entry.sourceName);
      if (!parsed.qualities.length) {
        throw new Error('Не удалось получить прямую ссылку на видео для скачивания');
      }

      const chosen =
        parsed.qualities.find((q) => q.quality === entry.quality) ||
        parsed.qualities.find((q) => q.quality === '1080') ||
        parsed.qualities.find((q) => q.quality === '720') ||
        parsed.qualities[0];

      entry.quality = chosen.quality;
      entry.referer = parsed.headers.Referer;

      const folder = path.join(this.storage.getDownloadsDir(), sanitizeName(entry.releaseTitle));
      fs.mkdirSync(folder, { recursive: true });
      const baseFileName = `${String(entry.position).padStart(2, '0')} - ${sanitizeName(entry.typeName)} [${chosen.quality}]`;

      const headers: Record<string, string> = { 'User-Agent': DESKTOP_UA, ...(parsed.headers ?? {}) };

      if (chosen.type === 'hls') {
        const tsPath = path.join(folder, `${baseFileName}.ts`);
        entry.filePath = tsPath;
        await this.downloadHls(entry, chosen.src, headers, tsPath, ctrl.signal);

        if (await this.hasFfmpeg()) {
          const mp4Path = path.join(folder, `${baseFileName}.mp4`);
          await new Promise<void>((resolve) => {
            execFile('ffmpeg', ['-y', '-i', tsPath, '-c', 'copy', '-bsf:a', 'aac_adtstoasc', mp4Path], (err) => {
              if (!err && fs.existsSync(mp4Path)) {
                try {
                  fs.unlinkSync(tsPath);
                } catch {}
                entry.filePath = mp4Path;
              }
              resolve();
            });
          });
        }
      } else {
        const mp4Path = path.join(folder, `${baseFileName}.mp4`);
        entry.filePath = mp4Path;
        await this.downloadDirect(entry, chosen.src, headers, mp4Path, ctrl.signal);
      }

      entry.status = 'completed';
      entry.percent = 100;
      entry.speedBps = 0;
      this.emit();
    } catch (err) {
      if (entry.filePath && fs.existsSync(entry.filePath)) {
        try {
          fs.unlinkSync(entry.filePath);
        } catch {}
      }
      if (ctrl.signal.aborted) {
        entry.status = 'cancelled';
      } else {
        entry.status = 'error';
        entry.error = err instanceof Error ? err.message : String(err);
      }
      entry.speedBps = 0;
      this.emit();
    } finally {
      this.abortControllers.delete(id);
    }
  }

  private async downloadDirect(
    entry: DownloadEntry,
    url: string,
    headers: Record<string, string>,
    outPath: string,
    signal: AbortSignal,
  ): Promise<void> {
    const resp = await fetch(url, { headers, signal });
    if (!resp.ok || !resp.body) throw new Error(`HTTP ${resp.status}`);
    const total = Number(resp.headers.get('content-length') || 0);
    entry.totalBytes = total;

    const ws = fs.createWriteStream(outPath);
    const reader = resp.body.getReader();
    let downloaded = 0;
    let lastEmit = Date.now();
    let lastBytes = 0;

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          ws.write(Buffer.from(value));
          downloaded += value.byteLength;
          entry.downloadedBytes = downloaded;
          const now = Date.now();
          if (now - lastEmit >= 350) {
            entry.speedBps = Math.round(((downloaded - lastBytes) / (now - lastEmit)) * 1000);
            entry.percent = total > 0 ? Math.min(99, Math.round((downloaded / total) * 100)) : 0;
            lastEmit = now;
            lastBytes = downloaded;
            this.emit();
          }
        }
      }
    } finally {
      await closeWriteStream(ws);
    }
  }

  private async downloadHls(
    entry: DownloadEntry,
    manifestUrl: string,
    headers: Record<string, string>,
    outPath: string,
    signal: AbortSignal,
  ): Promise<void> {
    let url = manifestUrl;
    let resp = await fetch(url, { headers, signal });
    if (!resp.ok) throw new Error(`HLS HTTP ${resp.status}`);
    let text = await resp.text();

    // If master playlist, pick highest bandwidth variant
    if (text.includes('#EXT-X-STREAM-INF')) {
      const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      const variants: Array<{ bw: number; uri: string }> = [];
      for (let i = 0; i < lines.length; i++) {
        if (lines[i].startsWith('#EXT-X-STREAM-INF')) {
          const bw = Number(/BANDWIDTH=(\d+)/.exec(lines[i])?.[1] || 0);
          const next = lines[i + 1];
          if (next && !next.startsWith('#')) {
            variants.push({ bw, uri: new URL(next, url).href });
          }
        }
      }
      if (variants.length) {
        variants.sort((a, b) => b.bw - a.bw);
        url = variants[0].uri;
        resp = await fetch(url, { headers, signal });
        if (!resp.ok) throw new Error(`HLS variant HTTP ${resp.status}`);
        text = await resp.text();
      }
    }

    const segments = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#'))
      .map((l) => new URL(l, url).href);

    if (!segments.length) throw new Error('HLS плейлист не содержит сегментов');

    const ws = fs.createWriteStream(outPath);
    let downloaded = 0;
    let lastEmit = Date.now();
    let lastBytes = 0;

    try {
      for (let i = 0; i < segments.length; i++) {
        signal.throwIfAborted();
        const segResp = await fetch(segments[i], { headers, signal });
        if (!segResp.ok) throw new Error(`Сегмент ${i + 1}: HTTP ${segResp.status}`);
        const buf = Buffer.from(await segResp.arrayBuffer());
        ws.write(buf);
        downloaded += buf.byteLength;
        entry.downloadedBytes = downloaded;
        entry.percent = Math.min(99, Math.round(((i + 1) / segments.length) * 100));
        const now = Date.now();
        if (now - lastEmit >= 350 || i === segments.length - 1) {
          entry.speedBps = Math.round(((downloaded - lastBytes) / Math.max(1, now - lastEmit)) * 1000);
          lastEmit = now;
          lastBytes = downloaded;
          this.emit();
        }
      }
    } finally {
      await closeWriteStream(ws);
    }
  }
}
