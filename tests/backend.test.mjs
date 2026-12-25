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
const resumeMod = await import(`file://${bundleModule('src/utils/resumeEpisode.ts', 'resumeEpisode.cjs')}`);
const hotkeyMod = await import(`file://${bundleModule('src/utils/hotkeyFormat.ts', 'hotkeyFormat.cjs')}`);
const storageMod = await import(`file://${bundleModule('electron/storage.ts', 'storage.cjs')}`);

const { decodeKodikRot18Base64, extractSibnetSource, detectStreamType } = parsersMod.default ?? parsersMod;
const { rewriteM3u8Manifest } = proxyMod.default ?? proxyMod;
const { MINIPLAYER_PRESETS, clampAspect16x9, computeSnapPosition, resolvePresetSize } = miniMod.default ?? miniMod;
const {
  normalizeTimestampMs,
  pickInitialDubType,
  pickInitialSource,
  resolveResumeTarget,
} = resumeMod.default ?? resumeMod;
const {
  codeToElectronKey,
  keyboardEventToAccelerator,
  formatAcceleratorForDisplay,
} = hotkeyMod.default ?? hotkeyMod;
const { AppStorage } = storageMod.default ?? storageMod;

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

test('Resume episode resolver handles local progress, cloud phone sync, watched fallback, and timestamps', () => {
  const episodes = [
    { position: 1, name: '1 серия', url: 'u1', is_watched: false },
    { position: 2, name: '2 серия', url: 'u2', is_watched: false },
    { position: 3, name: '3 серия', url: 'u3', is_watched: false },
    { position: 4, name: '4 серия', url: 'u4', is_watched: false },
    { position: 5, name: '5 серия', url: 'u5', is_watched: false },
  ];

  // normalizeTimestampMs converts seconds to ms
  assert.equal(normalizeTimestampMs(1700000000), 1700000000000);
  assert.equal(normalizeTimestampMs(1700000000123), 1700000000123);
  assert.equal(normalizeTimestampMs(0), 0);

  // Local progress resumes exact episode and timestamp
  const localMid = {
    releaseId: 1,
    releaseTitle: 'Test',
    releaseImage: '',
    typeId: 10,
    typeName: 'AniLibria',
    sourceId: 100,
    sourceName: 'Kodik',
    position: 4,
    episodeName: '4 серия',
    episodeUrl: 'u4',
    currentTime: 320,
    duration: 1400,
    updatedAt: 2000000000000,
  };
  assert.deepEqual(resolveResumeTarget(episodes, localMid, null), {
    episodeIndex: 3,
    episode: episodes[3],
    startTime: 320,
    reason: 'local',
    lastWatchedName: '4 серия',
  });

  // Local progress >= 92% advances to next episode at 0s
  const localDone = { ...localMid, currentTime: 1320, duration: 1400 };
  const doneTarget = resolveResumeTarget(episodes, localDone, null);
  assert.equal(doneTarget.episodeIndex, 4);
  assert.equal(doneTarget.startTime, 0);
  assert.equal(doneTarget.reason, 'local');
  assert.equal(doneTarget.lastWatchedName, '4 серия');

  // Cloud last_view_episode unwatched resumes same episode
  const cloudUnwatched = {
    id: 1,
    last_view_timestamp: 1700000500,
    last_view_episode: { position: 3, name: '3 серия', url: 'u3', is_watched: false },
  };
  const cu = resolveResumeTarget(episodes, null, cloudUnwatched);
  assert.equal(cu.episodeIndex, 2);
  assert.equal(cu.startTime, 0);
  assert.equal(cu.reason, 'cloud-last');

  // Cloud last_view_episode watched advances to next episode
  const cloudWatched = {
    id: 1,
    last_view_timestamp: 1700000500,
    last_view_episode: { position: 3, name: '3 серия', url: 'u3', is_watched: true },
  };
  const cw = resolveResumeTarget(episodes, null, cloudWatched);
  assert.equal(cw.episodeIndex, 3);
  assert.equal(cw.startTime, 0);
  assert.equal(cw.reason, 'cloud-next');

  // Newer cloud timestamp (in seconds) overrides stale local progress (in ms)
  const staleLocal = { ...localMid, position: 1, currentTime: 60, updatedAt: 1700000100000 };
  const newerCloud = resolveResumeTarget(episodes, staleLocal, cloudWatched);
  assert.equal(newerCloud.episodeIndex, 3);
  assert.equal(newerCloud.reason, 'cloud-next');
  assert.equal(newerCloud.startTime, 0);

  // Account is_watched fallback when last_view_episode is absent
  const watchedEpisodes = episodes.map((e) => (e.position <= 2 ? { ...e, is_watched: true } : e));
  const wf = resolveResumeTarget(watchedEpisodes, null, null);
  assert.equal(wf.episodeIndex, 2);
  assert.equal(wf.reason, 'watched-next');
  assert.equal(wf.lastWatchedName, '2 серия');
});

test('pickInitialDubType and pickInitialSource follow priority order', () => {
  const types = [
    { id: 1, name: 'Default' },
    { id: 2, name: 'Pinned', pinned: true },
    { id: 3, name: 'Local' },
    { id: 4, name: 'Cloud' },
    { id: 5, name: 'Explicit' },
  ];
  const sources = [
    { id: 10, name: 'S1' },
    { id: 20, name: 'S2' },
    { id: 30, name: 'S3' },
    { id: 40, name: 'S4' },
  ];
  const localProgress = {
    releaseId: 1,
    releaseTitle: 'T',
    releaseImage: '',
    typeId: 3,
    typeName: 'Local',
    sourceId: 20,
    sourceName: 'S2',
    position: 2,
    episodeName: '2',
    episodeUrl: '',
    currentTime: 50,
    duration: 1000,
    updatedAt: 1700000500000,
  };
  const olderCloudRelease = {
    id: 1,
    last_view_timestamp: 1700000100,
    last_view_episode: {
      position: 4,
      name: '4',
      url: '',
      sourceId: 30,
      source: { id: 30, name: 'S3', type: { id: 4, name: 'Cloud' } },
    },
  };
  const newerCloudRelease = { ...olderCloudRelease, last_view_timestamp: 1700000900 };
  const dubPref = { typeId: 2, typeName: 'Pinned', sourceId: 40, sourceName: 'S4' };

  // Explicit wins
  assert.equal(pickInitialDubType(types, { explicitTypeId: 5, localProgress, release: newerCloudRelease })?.id, 5);
  assert.equal(pickInitialSource(sources, 5, { explicitSourceId: 10, localProgress, release: newerCloudRelease })?.id, 10);

  // Newer cloud overrides local progress
  assert.equal(pickInitialDubType(types, { localProgress, dubPref, release: newerCloudRelease })?.id, 4);
  assert.equal(pickInitialSource(sources, 4, { localProgress, dubPref, release: newerCloudRelease })?.id, 30);

  // Local progress wins over older cloud and pinned
  assert.equal(pickInitialDubType(types, { localProgress, dubPref, release: olderCloudRelease })?.id, 3);
  assert.equal(pickInitialSource(sources, 3, { localProgress, dubPref, release: olderCloudRelease })?.id, 20);

  // Without local/cloud, pinned wins and matching dubPref source wins
  assert.equal(pickInitialDubType(types, { dubPref: { ...dubPref, typeId: 1 } })?.id, 1);
  assert.equal(pickInitialDubType(types, {})?.id, 2);
  assert.equal(pickInitialSource(sources, 2, { dubPref })?.id, 40);
});

test('hotkeyFormat converts layout-independent codes and formats labels', () => {
  assert.equal(codeToElectronKey('KeyS'), 'S');
  assert.equal(codeToElectronKey('ArrowRight'), 'Right');
  assert.equal(codeToElectronKey('Numpad1'), 'num1');
  assert.equal(codeToElectronKey('ControlLeft'), null);
  assert.equal(codeToElectronKey('Escape'), null);

  assert.equal(keyboardEventToAccelerator({ code: 'KeyS' }), null);
  assert.equal(
    keyboardEventToAccelerator({ code: 'KeyS', ctrlKey: true, altKey: true }),
    'CommandOrControl+Alt+S',
  );
  assert.equal(
    keyboardEventToAccelerator({ code: 'ArrowRight', ctrlKey: true, altKey: true }),
    'CommandOrControl+Alt+Right',
  );
  assert.equal(keyboardEventToAccelerator({ code: 'F9' }), 'F9');
  assert.equal(keyboardEventToAccelerator({ code: 'Numpad5' }), 'num5');
  assert.equal(keyboardEventToAccelerator({ code: 'MediaPlayPause' }), 'MediaPlayPause');

  assert.equal(formatAcceleratorForDisplay('CommandOrControl+Alt+Right'), 'Ctrl + Alt + →');
  assert.equal(formatAcceleratorForDisplay('CommandOrControl+Alt+Space'), 'Ctrl + Alt + Пробел');
  assert.equal(formatAcceleratorForDisplay('num3'), 'Num 3');
  assert.equal(formatAcceleratorForDisplay(''), 'Не задано');
});

test('AppStorage persists playbackRate and globalHotkeys and migrates placeholder updateRepo', () => {
  const dir = path.join(tmpDir, 'storage-test');
  fs.mkdirSync(path.join(dir, 'anixart-pc-data'), { recursive: true });
  fs.writeFileSync(
    path.join(dir, 'anixart-pc-data', 'settings.json'),
    JSON.stringify({ updateRepo: 'YOUR_GITHUB_USERNAME/AnixartPC', playbackRate: 1 }),
    'utf8',
  );

  const s1 = new AppStorage(dir);
  assert.equal(s1.settings.updateRepo, 'teriyask15/AnixartPC');
  assert.equal(s1.settings.globalHotkeys.nextEpisode, 'CommandOrControl+Alt+Right');

  s1.updateSettings({
    playbackRate: 1.75,
    globalHotkeys: { ...s1.settings.globalHotkeys, nextEpisode: 'F10', toggleGhost: 'CommandOrControl+Shift+X' },
  });

  const s2 = new AppStorage(dir);
  assert.equal(s2.settings.playbackRate, 1.75);
  assert.equal(s2.settings.globalHotkeys.nextEpisode, 'F10');
  assert.equal(s2.settings.globalHotkeys.toggleGhost, 'CommandOrControl+Shift+X');
  assert.equal(s2.settings.miniPlayer.ghostHotkey, 'CommandOrControl+Shift+X');
});

test.after(() => {
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {}
});
