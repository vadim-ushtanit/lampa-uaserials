import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const src = await readFile(new URL('../src/kodik.js', import.meta.url), 'utf8');
const kodikQuality = new Function(src + '\nreturn kodikQuality;')();

const BASE = 'https://p14.solodcdn.com/s/m/aHR0cHM6/abc:2026122003/';
const link = (q) => BASE + q + '.mp4:hls:manifest.m3u8';
const ident = (s) => s;
const PLAYLIST = '#EXTM3U\n#EXTINF:6.000,\n./x.ts\n';

function run(links, have) {
  const probed = [];
  return new Promise((resolve) => {
    kodikQuality.upgrade({ links }, ident, (json) => resolve({ links: json.links, probed }), (url, ok, fail) => {
      probed.push(kodikQuality.fileQuality(url));
      setTimeout(() => (have.includes(kodikQuality.fileQuality(url)) ? ok(PLAYLIST) : fail({ status: 500 })), 1);
    });
  });
}

test('relabels the fake 720 and finds the hidden 720 and 1080 files', async () => {
  const r = await run({ 360: [{ src: link(360) }], 480: [{ src: link(480) }], 720: [{ src: link(480) }] }, [720, 1080]);
  assert.deepEqual(Object.keys(r.links).sort((a, b) => a - b), ['360', '480', '720', '1080']);
  assert.equal(r.links['720'][0].src, link(720));
  assert.equal(r.links['1080'][0].src, link(1080));
  assert.deepEqual(r.probed.sort(), [1080, 720].sort());
});

test('real 720 without a 1080 file: only 1080 is probed, links unchanged', async () => {
  const r = await run({ 480: [{ src: link(480) }], 720: [{ src: link(720) }] }, []);
  assert.deepEqual(r.probed, [1080]);
  assert.deepEqual(Object.keys(r.links), ['480', '720']);
  assert.equal(r.links['720'][0].src, link(720));
});

test('error pages are not taken as playlists', () => {
  assert.equal(kodikQuality.isPlaylist('<html>500</html>'), false);
  assert.equal(kodikQuality.isPlaylist(PLAYLIST), true);
});

test('links without a quality in the file name keep their keys and skip probing', async () => {
  const r = await run({ 720: [{ src: 'https://x.example/video/abc.m3u8' }] }, [1080]);
  assert.deepEqual(r.probed, []);
  assert.deepEqual(Object.keys(r.links), ['720']);
});
