import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root = process.cwd();
const tmpDir = path.join(root, 'tests', '.crashtest-tmp');
fs.mkdirSync(tmpDir, { recursive: true });

function bundleModule(entryRel, outName) {
  const out = path.join(tmpDir, outName);
  const electronStub = path.join(tmpDir, 'electron-stub.cjs');
  if (!fs.existsSync(electronStub)) {
    fs.writeFileSync(electronStub, 'module.exports = { BrowserWindow: class {}, screen: {} };', 'utf8');
  }
  execFileSync(
    process.platform === 'win32' ? 'npx.cmd' : 'npx',
    [
      'esbuild',
      path.join(root, entryRel),
      '--bundle',
      '--platform=node',
      '--format=cjs',
      `--alias:electron=${electronStub}`,
      `--outfile=${out}`,
    ],
    { shell: process.platform === 'win32', stdio: 'pipe' },
  );
  return out;
}

const parsersMod = await import(`file://${bundleModule('electron/mediaParsers.ts', 'parsers.cjs')}`);
const proxyMod = await import(`file://${bundleModule('electron/mediaProxy.ts', 'proxy.cjs')}`);
const storageMod = await import(`file://${bundleModule('electron/storage.ts', 'storage.cjs')}`);
const miniMod = await import(`file://${bundleModule('electron/miniplayer.ts', 'mini.cjs')}`);

const { parseEpisodeVideo } = parsersMod.default ?? parsersMod;
const { MediaProxyServer, isPrivateOrLoopbackHost } = proxyMod.default ?? proxyMod;
const { AppStorage } = storageMod.default ?? storageMod;
const { clampAspect16x9, resolvePresetSize, computeSnapPosition } = miniMod.default ?? miniMod;

const UA = 'AnixartApp/10.0-26090418 (Android 14; SDK 34; x86_64; OnePlus NE2210; ru)';
const BASE = 'https://api-s.anixsekai.com';
const API_HEADERS = { 'User-Agent': UA, 'API-Version': 'v2' };

async function apiJson(method, apiPath, body, isForm = false) {
  const headers = { ...API_HEADERS };
  let payload;
  if (body !== undefined && method !== 'GET') {
    if (isForm) {
      headers['Content-Type'] = 'application/x-www-form-urlencoded';
      payload = new URLSearchParams(body).toString();
    } else {
      headers['Content-Type'] = 'application/json';
      payload = JSON.stringify(body);
    }
  }
  const r = await fetch(`${BASE}/${apiPath}`, { method, headers, body: payload });
  assert.equal(r.status, 200, `${method} ${apiPath} HTTP ${r.status}`);
  return r.json();
}

test('Suite 1: Live Anixart API contract & search releases normalization', async () => {
  const [filter, search, hub, sched, missing, random, cols, chans, qr] = await Promise.all([
    apiJson('POST', 'filter/0', {}),
    apiJson('POST', 'search/releases/0', { query: 'наруто', searchBy: 0 }),
    apiJson('GET', 'discover/hub'),
    apiJson('GET', 'schedule'),
    apiJson('GET', 'release/999999999'),
    apiJson('GET', 'release/random'),
    apiJson('GET', 'collection/all/0'),
    apiJson('POST', 'channel/all/0', {}),
    apiJson('POST', 'auth/qr/create', { device: 'Anixart PC' }, true),
  ]);

  assert.equal(filter.code, 0);
  assert.ok(Array.isArray(filter.content) && filter.content.length > 0);

  assert.equal(search.code, 0);
  assert.ok(Array.isArray(search.releases) && search.releases.length > 0, 'search/releases returns releases array');

  assert.equal(hub.code, 0);
  assert.ok(Array.isArray(hub.watching));

  assert.equal(sched.code, 0);
  assert.ok('monday' in sched && 'sunday' in sched);

  assert.equal(missing.code, 2);
  assert.equal(missing.release, null);

  assert.equal(random.code, 0);
  assert.ok(random.release?.id);

  assert.equal(cols.code, 0);
  assert.ok(cols.content.length > 0);

  assert.equal(chans.code, 0);
  assert.ok(chans.content.length > 0);

  assert.equal(qr.code, 0);
  assert.ok(qr.key && qr.secret && qr.pin, 'QR create returns key, secret, pin');
});

test('Suite 2: Live multi-source parsers (Kodik + AniLibria/Liberty)', async () => {
  const kodik = await parseEpisodeVideo(
    'https://kodikplayer.com/seria/1478935/0507992dd7e5401d07185244b1692f57/720p',
    'Kodik',
  );
  assert.ok(kodik.qualities.length >= 1, 'Kodik returns qualities');
  const kr = await fetch(kodik.qualities[0].src, { headers: kodik.headers });
  assert.equal(kr.status, 200, 'Kodik HLS manifest returns 200');
  await kr.body?.cancel();

  const libria = await parseEpisodeVideo(
    'https://anixart.libria.fun/public/iframe.php?id=9972&ep=1',
    'Liberty',
  );
  assert.ok(libria.qualities.length >= 1, 'AniLibria/Liberty returns HLS qualities');
  const lr = await fetch(libria.qualities[0].src, { headers: libria.headers });
  assert.equal(lr.status, 200, 'AniLibria HLS manifest returns 200');
  await lr.body?.cancel();
});

test('Suite 3: MediaProxyServer security (SSRF/token), rewrite, concurrency & abrupt abort', async () => {
  const storageDir = fs.mkdtempSync(path.join(os.tmpdir(), 'anix-proxy-'));
  const storage = new AppStorage(storageDir);
  const server = new MediaProxyServer(storage);
  await server.start();

  try {
    assert.equal(isPrivateOrLoopbackHost('127.0.0.1'), true);
    assert.equal(isPrivateOrLoopbackHost('localhost'), true);
    assert.equal(isPrivateOrLoopbackHost('192.168.1.5'), true);
    assert.equal(isPrivateOrLoopbackHost('169.254.169.254'), true);
    assert.equal(isPrivateOrLoopbackHost('172.16.0.1'), true);
    assert.equal(isPrivateOrLoopbackHost('cloud.kodik-storage.com'), false);

    // Bad/missing token
    assert.equal((await fetch(`${server.getOrigin()}/stream?url=https://example.com`)).status, 403);
    assert.equal((await fetch(`${server.getOrigin()}/stream?token=wrong&url=https://example.com`)).status, 403);

    // SSRF & scheme blocks
    for (const blocked of [
      'http://127.0.0.1:80/secret',
      'http://localhost:8080/admin',
      'http://192.168.1.1/',
      'http://169.254.169.254/latest/meta-data/',
      'file:///C:/Windows/win.ini',
    ]) {
      const r = await fetch(`${server.getOrigin()}/stream?token=${server.token}&url=${encodeURIComponent(blocked)}`);
      assert.equal(r.status, 403, `Expected 403 for ${blocked}`);
    }

    // Invalid local download
    assert.equal((await fetch(`${server.getOrigin()}/local?token=${server.token}&id=missing`)).status, 404);

    // Live proxied HLS manifest + 10 concurrent requests
    const kodik = await parseEpisodeVideo(
      'https://kodikplayer.com/seria/1478935/0507992dd7e5401d07185244b1692f57/720p',
      'Kodik',
    );
    const proxiedUrl = server.buildStreamUrl(kodik.qualities[0].src, kodik.headers);
    const results = await Promise.all(Array.from({ length: 10 }, () => fetch(proxiedUrl)));
    for (const r of results) {
      assert.equal(r.status, 200);
      const txt = await r.text();
      assert.ok(txt.includes('/stream?token='), 'Manifest URIs rewritten through local proxy');
    }

    // Abrupt client socket destroy must not crash server
    await new Promise((resolve) => {
      const req = http.get(proxiedUrl, (res) => {
        res.destroy();
        resolve();
      });
      req.on('error', () => resolve());
      req.setTimeout(2000, () => {
        req.destroy();
        resolve();
      });
    });

    // Server still healthy after abrupt abort
    const after = await fetch(proxiedUrl);
    assert.equal(after.status, 200);
    await after.body?.cancel();
  } finally {
    server.stop();
    fs.rmSync(storageDir, { recursive: true, force: true });
  }
});

test('Suite 4: Storage corrupt JSON recovery & MiniPlayer fuzzing', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'anix-storage-'));
  const dataDir = path.join(dir, 'anixart-pc-data');
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(path.join(dataDir, 'settings.json'), '{CORRUPT JSON!!!', 'utf8');
  fs.writeFileSync(path.join(dataDir, 'accounts.json'), 'not-json', 'utf8');
  fs.writeFileSync(path.join(dataDir, 'progress.json'), '[1,2,3', 'utf8');

  const st = new AppStorage(dir);
  assert.equal(st.settings.theme, 'dark');
  assert.deepEqual(st.accounts, []);
  assert.equal(st.activeAccountId, null);
  st.updateSettings({ theme: 'amoled' });
  assert.equal(st.settings.theme, 'amoled');
  fs.rmSync(dir, { recursive: true, force: true });

  // Fuzz mini-player math
  assert.deepEqual(clampAspect16x9(-500, -100), { width: 240, height: 135 });
  assert.deepEqual(clampAspect16x9(99999, 99999), { width: 1280, height: 720 });
  assert.deepEqual(resolvePresetSize('custom', 100, 100, false), { width: 240, height: 135 });
  const tinyWa = { x: 0, y: 0, width: 300, height: 200 };
  const snap = computeSnapPosition(tinyWa, 560, 315, 'bottom-right', 16);
  assert.equal(Number.isFinite(snap.x) && Number.isFinite(snap.y), true);
  assert.equal(snap.x, 16);
  assert.equal(snap.y, 16);
});

test.after(() => {
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {}
});
