import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const tmpDir = path.join(root, 'tests', '.tmp');
fs.mkdirSync(tmpDir, { recursive: true });

// Compile pure logic modules for unit testing with esbuild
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

const parsersMod = await import(`file://${bundleModule('electron/mediaParsers.ts', 'mediaParsers.cjs')}`);
const proxyMod = await import(`file://${bundleModule('electron/mediaProxy.ts', 'mediaProxy.cjs')}`);
const miniMod = await import(`file://${bundleModule('electron/miniplayer.ts', 'miniplayer.cjs')}`);

const { decodeKodikRot18Base64, extractSibnetSource, detectStreamType } = parsersMod.default ?? parsersMod;
const { rewriteM3u8Manifest } = proxyMod.default ?? proxyMod;
const { MINIPLAYER_PRESETS, clampAspect16x9, computeSnapPosition, resolvePresetSize } = miniMod.default ?? miniMod;

test('Kodik ROT18 + base64 decoder handles plain URLs and encoded links', () => {
  assert.equal(decodeKodikRot18Base64('//cloud.kodik-storage.com/a.m3u8'), 'https://cloud.kodik-storage.com/a.m3u8');
  const raw = 'https://example.com/video/1080.m3u8';
  const b64 = Buffer.from(raw, 'utf8').toString('base64');
  // Inverse of +18 is +8
  const enc = b64.replace(/[a-zA-Z]/g, (c) => {
    const off = c <= 'Z' ? 65 : 97;
    return String.fromCharCode(((c.charCodeAt(0) - off + 8) % 26) + off);
  });
  assert.equal(decodeKodikRot18Base64(enc), raw);
});

test('Sibnet extractor parses src from script tag', () => {
  const html = `player.src([{src: "/v/abc123/999.mp4", type: "video/mp4"}]);`;
  assert.equal(extractSibnetSource(html), '/v/abc123/999.mp4');
  assert.equal(extractSibnetSource('no video here'), null);
});

test('Stream type detector classifies HLS and MP4', () => {
  assert.equal(detectStreamType('https://cdn.test/master.m3u8?x=1'), 'hls');
  assert.equal(detectStreamType('https://cdn.test/ep1.mp4'), 'mp4');
  assert.equal(detectStreamType('https://cdn.test/file', 'application/vnd.apple.mpegurl'), 'hls');
});

test('HLS m3u8 rewriter wraps relative, absolute, and URI attributes through local proxy', () => {
  const manifest = [
    '#EXTM3U',
    '#EXT-X-VERSION:3',
    '#EXT-X-KEY:METHOD=AES-128,URI="key.bin"',
    '#EXTINF:6.0,',
    'seg1.ts',
    '#EXTINF:6.0,',
    'https://other.cdn/seg2.ts',
  ].join('\n');

  const out = rewriteM3u8Manifest(
    manifest,
    'https://origin.cdn/path/index.m3u8',
    'http://127.0.0.1:45678',
    'tok123',
    'https://kodikplayer.com/',
  );

  assert.ok(out.includes('URI="http://127.0.0.1:45678/stream?token=tok123&url=https%3A%2F%2Forigin.cdn%2Fpath%2Fkey.bin'));
  assert.ok(out.includes('http://127.0.0.1:45678/stream?token=tok123&url=https%3A%2F%2Forigin.cdn%2Fpath%2Fseg1.ts'));
  assert.ok(out.includes('http://127.0.0.1:45678/stream?token=tok123&url=https%3A%2F%2Fother.cdn%2Fseg2.ts'));
});

test('Mini-player presets, 16:9 clamp, and 4-corner snapping math', () => {
  assert.equal(MINIPLAYER_PRESETS.xs.width, 320);
  assert.equal(MINIPLAYER_PRESETS.m.width, 560);
  assert.equal(MINIPLAYER_PRESETS.xl.height, 540);

  const clamped = clampAspect16x9(640, 100);
  assert.deepEqual(clamped, { width: 640, height: 360 });

  assert.deepEqual(resolvePresetSize('l', 500, 300, true), { width: 720, height: 405 });
  assert.deepEqual(resolvePresetSize('custom', 400, 300, false), { width: 400, height: 300 });

  const wa = { x: 0, y: 0, width: 1920, height: 1032 };
  assert.deepEqual(computeSnapPosition(wa, 560, 315, 'top-left', 16), { x: 16, y: 16 });
  assert.deepEqual(computeSnapPosition(wa, 560, 315, 'top-right', 16), { x: 1344, y: 16 });
  assert.deepEqual(computeSnapPosition(wa, 560, 315, 'bottom-left', 16), { x: 16, y: 701 });
  assert.deepEqual(computeSnapPosition(wa, 560, 315, 'bottom-right', 16), { x: 1344, y: 701 });
});

test.after(() => {
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {}
});
