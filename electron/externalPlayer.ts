import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn, execFileSync } from 'node:child_process';

export interface DetectedPlayer {
  id: 'mpv' | 'vlc' | 'potplayer';
  name: string;
  path: string;
}

const CANDIDATES: Array<{ id: 'mpv' | 'vlc' | 'potplayer'; name: string; exes: string[]; paths: string[] }> = [
  {
    id: 'mpv',
    name: 'MPV Player',
    exes: ['mpv.exe'],
    paths: [
      'C:\\Program Files\\mpv\\mpv.exe',
      'C:\\mpv\\mpv.exe',
      path.join(process.env.LOCALAPPDATA || '', 'Programs', 'mpv', 'mpv.exe'),
    ],
  },
  {
    id: 'vlc',
    name: 'VLC Media Player',
    exes: ['vlc.exe'],
    paths: [
      'C:\\Program Files\\VideoLAN\\VLC\\vlc.exe',
      'C:\\Program Files (x86)\\VideoLAN\\VLC\\vlc.exe',
    ],
  },
  {
    id: 'potplayer',
    name: 'PotPlayer',
    exes: ['PotPlayerMini64.exe', 'PotPlayerMini.exe'],
    paths: [
      'C:\\Program Files\\DAUM\\PotPlayer\\PotPlayerMini64.exe',
      'C:\\Program Files (x86)\\DAUM\\PotPlayer\\PotPlayerMini.exe',
    ],
  },
];

function findInPath(exe: string): string | null {
  try {
    const out = execFileSync('where.exe', [exe], { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString('utf8')
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    return out[0] ?? null;
  } catch {
    return null;
  }
}

export function detectExternalPlayers(): DetectedPlayer[] {
  const found: DetectedPlayer[] = [];
  for (const c of CANDIDATES) {
    let exePath: string | null = null;
    for (const p of c.paths) {
      if (p && fs.existsSync(p)) {
        exePath = p;
        break;
      }
    }
    if (!exePath) {
      for (const exe of c.exes) {
        const hit = findInPath(exe);
        if (hit) {
          exePath = hit;
          break;
        }
      }
    }
    if (exePath) {
      found.push({ id: c.id, name: c.name, path: exePath });
    }
  }
  return found;
}

export function launchExternalPlayer(options: {
  player: 'auto' | 'mpv' | 'vlc' | 'potplayer' | 'custom';
  customPath?: string;
  url: string;
  title?: string;
  referer?: string;
}): { ok: boolean; playerName?: string; error?: string } {
  let exePath = '';
  let playerId: string = options.player;

  if (options.player === 'custom') {
    if (!options.customPath || !fs.existsSync(options.customPath)) {
      return { ok: false, error: 'Указанный путь к плееру не найден' };
    }
    exePath = options.customPath;
  } else {
    const detected = detectExternalPlayers();
    const target =
      options.player === 'auto' ? detected[0] : detected.find((d) => d.id === options.player);
    if (!target) {
      return { ok: false, error: 'Внешний плеер (MPV / VLC / PotPlayer) не найден на ПК' };
    }
    exePath = target.path;
    playerId = target.id;
  }

  const args: string[] = [];
  if (playerId === 'mpv') {
    args.push('--force-window=yes');
    if (options.title) args.push(`--title=${options.title}`);
    if (options.referer) args.push(`--referrer=${options.referer}`);
    args.push(options.url);
  } else if (playerId === 'vlc') {
    if (options.title) args.push(`--meta-title=${options.title}`);
    if (options.referer) args.push(`--http-referrer=${options.referer}`);
    args.push(options.url);
  } else {
    // PotPlayer / generic
    if (options.title) {
      const m3u = path.join(os.tmpdir(), `anixart-play-${Date.now()}.m3u8`);
      fs.writeFileSync(m3u, `#EXTM3U\n#EXTINF:-1,${options.title}\n${options.url}\n`, 'utf8');
      args.push(m3u);
    } else {
      args.push(options.url);
    }
  }

  try {
    const child = spawn(exePath, args, { detached: true, stdio: 'ignore' });
    child.unref();
    return { ok: true, playerName: path.basename(exePath) };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}
