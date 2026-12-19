// Decoder vectors are from real tortuga.tw pages (vod/5951 marker 0x52, embed/159 marker 0xf1).
// Page-parsing tests use synthetic pages encoded the same way.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

async function loadStatics() {
  const src = await readFile(new URL('../src/uaserials.js', import.meta.url), 'utf8');
  const a = src.indexOf('    // Decrypted tabs -> tortuga pages to load.');
  const b = src.indexOf('    uaserials.initSettings');
  return new Function('atob', 'escape', 'function uaserials() {}\n' + src.slice(a, b) + '\nreturn uaserials;')(atob, escape);
}

function encodeLikeTortuga(text, marker = 0x52) {
  const bytes = Buffer.from(text, 'utf8');
  const out = Buffer.alloc(bytes.length + 1);
  out[0] = marker;
  bytes.forEach((b, i) => { out[i + 1] = b ^ ((marker + 13 + 7 * i) & 255); });
  return out.toString('base64');
}

test('decodes real fields with different markers', async () => {
  const u = await loadStatics();
  assert.equal(u.decodeTortuga('UioHHhEJ6+j85LDGw94==='), 'uaserials.com');
  assert.equal(u.decodeTortuga('8Ytkf3ZoSElDRRMnJD8==='), 'uaserials.com');
  assert.equal(
    u.decodeTortuga('UgS2zqTBUwlAJ08yfA5rQBlDBmc1fa+RdHN+ZiYMBUVXTTI4MzpMHQdYDunt6v/Th9zD37CiprWFyNvMyTJVZHkxUFlA=='),
    '[Українські]https://tortuga.tw/player/subtitle/5951_ua.vtt'
  );
});

test('passes plain URLs through and rejects junk', async () => {
  const u = await loadStatics();
  assert.equal(u.decodeTortuga('https://x.test/a.m3u8'), 'https://x.test/a.m3u8');
  assert.equal(u.decodeTortuga(''), '');
});

test('parses multi-voice episode strings', async () => {
  const u = await loadStatics();
  const v = u.parseVoices('{Postmodern}https://c.test/a/index.m3u8(subtitle:[Українські]https://t.test/1_ua.vtt);{HDrezka Studio}https://c.test/b/index.m3u8(subtitle:)');
  assert.deepEqual(v, [
    { title: 'Postmodern', url: 'https://c.test/a/index.m3u8', subtitles: [{ label: 'Українські', url: 'https://t.test/1_ua.vtt' }] },
    { title: 'HDrezka Studio', url: 'https://c.test/b/index.m3u8', subtitles: false },
  ]);
});

test('parses a series embed page', async () => {
  const u = await loadStatics();
  const playlist = [{ title: 'Сезон 1', number: '1', season: '1', folder: [
    { id: '1-1', title: 'Серія 1', number: '1', file: '{A}https://c.test/1a.m3u8(subtitle:);{B}https://c.test/1b.m3u8(subtitle:)' },
    { id: '1-2', title: 'Серія 2', number: '2', file: '{A}https://c.test/2a.m3u8(subtitle:)' },
  ] }];
  const html = `new TortugaCore({st:"x", file: "${encodeLikeTortuga(JSON.stringify(playlist), 0xf1)}", poster: "", subtitle: ""});`;
  const res = u.parseTortugaPage(html, '');
  assert.equal(res.movies.length, 0);
  assert.equal(res.seasons[0].title, 'Сезон 1');
  assert.deepEqual(res.seasons[0].episodes.map((e) => [e.title, e.sounds.map((s) => s.title)]), [['Серія 1', ['A', 'B']], ['Серія 2', ['A']]]);
});

test('parses a film vod page with separate subtitle field', async () => {
  const u = await loadStatics();
  const html = `new TortugaCore({ file: "${encodeLikeTortuga('https://c.test/film/index.m3u8')}", subtitle: "${encodeLikeTortuga('[Українські]https://t.test/f_ua.vtt')}" });`;
  const res = u.parseTortugaPage(html, '');
  assert.deepEqual(res.movies, [{ title: '', url: 'https://c.test/film/index.m3u8', subtitles: [{ label: 'Українські', url: 'https://t.test/f_ua.vtt' }] }]);
});

test('playerTabs: single url, multi-track films, trailer skipped', async () => {
  const u = await loadStatics();
  assert.deepEqual(u.playerTabs([
    { tabName: 'Плеєр', autoswitch: false, episodes: [{ title: '1+1', url: 'https://tortuga.tw/vod/5775' }, { title: 'Дубляж', url: 'https://tortuga.tw/vod/133066' }] },
    { tabName: 'Трейлер', url: 'https://tortuga.tw/vod/5774' },
  ]), [
    { tabName: '1+1', url: 'https://tortuga.tw/vod/5775' },
    { tabName: 'Дубляж', url: 'https://tortuga.tw/vod/133066' },
  ]);
  assert.deepEqual(u.playerTabs([{ tabName: 'Плеєр', url: 'https://tortuga.tw/embed/159' }, null, { tabName: 'X', disabled: true, url: 'u' }]),
    [{ tabName: 'Плеєр', url: 'https://tortuga.tw/embed/159' }]);
});
