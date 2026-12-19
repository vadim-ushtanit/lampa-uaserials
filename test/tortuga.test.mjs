// Vectors taken from a real tortuga.tw embed page (tortuga.tw/vod/5951).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

async function loadDecode() {
  const src = await readFile(new URL('../src/uaserials.js', import.meta.url), 'utf8');
  const a = src.indexOf('    uaserials.decodeTortuga =');
  const b = src.indexOf('    uaserials.initSettings');
  return new Function('atob', 'escape', 'function uaserials() {}\n' + src.slice(a, b) + '\nreturn uaserials.decodeTortuga;')(atob, escape);
}

test('decodes parent_domain', async () => {
  const decode = await loadDecode();
  assert.equal(decode('UioHHhEJ6+j85LDGw94==='), 'uaserials.com');
});

test('decodes subtitle with Cyrillic label', async () => {
  const decode = await loadDecode();
  assert.equal(
    decode('UgS2zqTBUwlAJ08yfA5rQBlDBmc1fa+RdHN+ZiYMBUVXTTI4MzpMHQdYDunt6v/Th9zD37CiprWFyNvMyTJVZHkxUFlA=='),
    '[Українські]https://tortuga.tw/player/subtitle/5951_ua.vtt'
  );
});

test('passes plain URLs through and rejects junk', async () => {
  const decode = await loadDecode();
  assert.equal(decode('https://x.test/a.m3u8'), 'https://x.test/a.m3u8');
  assert.equal(decode(''), '');
});
