// Live end-to-end check against the real site, using the plugin's own decoders from src/:
// search -> title page -> decrypt player tabs -> tortuga page -> playlist -> HLS master.
// Usage: node scripts/check-live.mjs ["query" ...]   (default: a series and a film)
// Exits non-zero if any step fails, so it shows quickly when the site changes something.
import { readFile } from 'node:fs/promises';
import { bundleCrypto } from './crypto-bundle.mjs';

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const get = async (u) => {
  const r = await fetch(u, { headers: { 'User-Agent': UA } });
  if (!r.ok) throw new Error(`${r.status} for ${u.slice(0, 80)}`);
  return r.text();
};

const src = await readFile(new URL('../src/uaserials.js', import.meta.url), 'utf8');
const a = src.indexOf('    // Passphrase for the player blobs');
const b = src.indexOf('    uaserials.initSettings');
const crypto = await bundleCrypto(['pbkdf2', 'sha512', 'aes', 'enc-hex', 'enc-utf8']);
const u = new Function('Lampa', 'atob', 'escape', crypto + 'function uaserials() {}\n' + src.slice(a, b) + '\nreturn uaserials;')(
  { Storage: { get: () => '' } }, atob, escape);

let failed = 0;
for (const q of process.argv.slice(2).length ? process.argv.slice(2) : ['Squid Game', 'Dune Part Two']) {
  try {
    const search = await get('https://uaserials.com/index.php?do=search&subaction=search&story=' + encodeURIComponent(q));
    const link = (search.match(/<a class="uas-card" href="([^"]+)"/) || [])[1];
    if (!link) throw new Error('search: no results (markup changed?)');
    const page = await get(link);
    const tags = [...page.matchAll(/data-tag\d+='(\{[^']*\})'/g)].map((m) => JSON.parse(m[1]));
    if (!tags.length) throw new Error('page: no player-control tags');
    let tabs;
    try {
      tabs = tags.flatMap((t) => JSON.parse(u.decryptTag(u.passphrase(), t).replace(/\\/g, '')));
    } catch (e) {
      throw new Error('decrypt failed: passphrase rotated? (' + e.message + ')');
    }
    const player = tabs.find((t) => t.url && !/Трейлер/i.test(t.tabName || ''));
    if (!player) throw new Error('no player tab in ' + JSON.stringify(tabs));
    const res = u.parseTortugaPage(await get(player.url), '');
    const first = res.seasons.length ? res.seasons[0].episodes[0].sounds[0] : res.movies[0];
    if (!first) throw new Error('tortuga: nothing parsed (encoding changed?)');
    const master = await get(first.url);
    const sizes = [...master.matchAll(/RESOLUTION=(\d+x\d+)/g)].map((m) => m[1]);
    const what = res.seasons.length ? `${res.seasons.length} seasons, voices: ${[...new Set(res.seasons[0].episodes[0].sounds.map((s) => s.title))].join(', ')}` : 'film';
    console.log(`OK   ${q}: ${link.split('/').pop()} -> ${what}; stream ${sizes.join(', ') || 'single'}; subs ${first.subtitles ? first.subtitles.length : 0}`);
  } catch (e) {
    failed++;
    console.log(`FAIL ${q}: ${e.message}`);
  }
}
process.exit(failed ? 1 : 0);
