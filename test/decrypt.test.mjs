// Round-trip: encrypt like uaserials does (PBKDF2-SHA512/999 -> AES-256-CBC) with Node's crypto,
// then decrypt with the bundled crypto-js + uaserials.decryptTag from src/uaserials.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pbkdf2Sync, randomBytes, createCipheriv } from 'node:crypto';
import { bundleCrypto } from '../scripts/crypto-bundle.mjs';

function encryptLikeSite(pass, plaintext) {
  const salt = randomBytes(256);
  const iv = randomBytes(16);
  const key = pbkdf2Sync(pass, salt, 999, 32, 'sha512');
  const c = createCipheriv('aes-256-cbc', key, iv);
  const ciphertext = Buffer.concat([c.update(plaintext, 'utf8'), c.final()]).toString('base64');
  return { ciphertext, iv: iv.toString('hex'), salt: salt.toString('hex') };
}

async function loadDecrypt() {
  const src = await readFile(new URL('../src/uaserials.js', import.meta.url), 'utf8');
  const a = src.indexOf('    uaserials.decryptTag =');
  const b = src.indexOf('    // tortuga.tw TortugaCore fields');
  const code = (await bundleCrypto(['pbkdf2', 'sha512', 'aes', 'enc-hex', 'enc-utf8'])) +
    'function uaserials() {}\n' + src.slice(a, b) + '\nreturn uaserials.decryptTag;';
  return new Function(code)();
}

test('decryptTag round-trips a site-format blob', async () => {
  const decryptTag = await loadDecrypt();
  const data = [{ tabName: 'Плеєр', seasons: [{ title: '1 сезон', episodes: [{ title: '1 серія', sounds: [{ title: 'Netflix', source: { url: 'https://tortuga.tw/vod/1' } }] }] }] }];
  const tag = encryptLikeSite('test-pass', JSON.stringify(data));
  assert.deepEqual(JSON.parse(decryptTag('test-pass', tag)), data);
});

test('decryptTag fails on a wrong passphrase', async () => {
  const decryptTag = await loadDecrypt();
  const tag = encryptLikeSite('right', '[{"a":1}]');
  let out;
  try { out = decryptTag('wrong', tag); } catch (e) { out = null; }
  assert.notEqual(out, '[{"a":1}]');
});
