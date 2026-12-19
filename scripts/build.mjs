// Builds dist/online_mod.js = latest upstream nb557 online_mod.js + the UASerials source.
// Usage: node scripts/build.mjs [path/to/upstream/online_mod.js]
// Without an argument it downloads upstream from GitHub.
import { readFile, writeFile, mkdir, cp } from 'node:fs/promises';
import { Script } from 'node:vm';
import { bundleCrypto } from './crypto-bundle.mjs';

const UPSTREAM_URL = 'https://raw.githubusercontent.com/nb557/plugins/main/online_mod.js';
const root = new URL('..', import.meta.url);
const path = (p) => new URL(p, root);

async function loadUpstream(arg) {
  if (arg) return readFile(arg, 'utf8');
  const res = await fetch(UPSTREAM_URL);
  if (!res.ok) throw new Error(`upstream download failed: ${res.status}`);
  return res.text();
}

function replaceOnce(src, needle, replacement, what) {
  const first = src.indexOf(needle);
  if (first === -1 || src.indexOf(needle, first + 1) !== -1) {
    throw new Error(`patch point "${what}" not found exactly once; upstream changed, update scripts/build.mjs`);
  }
  return src.slice(0, first) + replacement + src.slice(first + needle.length);
}

const REGISTRY_ENTRY = `var Balancers = [{
      name: 'uaserials',
      title: 'UASerials',
      module: uaserials,
      config: {},
      search: true,
      kp: false,
      imdb: false,
      disabled: false
    }, {`;

const upstream = await loadUpstream(process.argv[2]);
const crypto = await bundleCrypto(['pbkdf2', 'sha512', 'aes', 'enc-hex', 'enc-utf8']);
const module = crypto + await readFile(path('src/uaserials.js'), 'utf8') + await readFile(path('src/catalog.js'), 'utf8') + await readFile(path('src/kodik.js'), 'utf8');
const upstreamStamp = (upstream.split('\n', 1)[0] || '').replace(/^\/\/\s*/, '').trim();

let out = upstream;
// 1. Module definition goes right before the registry (same scope as the other sources).
out = replaceOnce(out, '    var Balancers = [{', module + '    var Balancers = [{', 'Balancers registry');
// 2. Register it first in the list, so it shows at the top of the source picker.
out = replaceOnce(out, 'var Balancers = [{', REGISTRY_ENTRY, 'Balancers registry entry');
// 3. Start the catalogue (menu entry + Lampa.Api.sources.uaserials) with the plugin.
out = out.replace(/(\n {6}initMain\(\);)(\r?\n)/, (m, call, nl) => {
  if (out.match(/\n {6}initMain\(\);\r?\n/g).length !== 1) throw new Error('patch point "initMain call" not found exactly once; update scripts/build.mjs');
  return call + nl + '      uaserials.initCatalog();' + nl;
});
if (!out.includes('uaserials.initCatalog();')) throw new Error('patch point "initMain call" not found; update scripts/build.mjs');
// 4. Kodik: relabel links to the file they really point at and probe the unlisted 720/1080 files
//    (src/kodik.js). Runs once per link response, then upstream's own handler continues.
out = replaceOnce(out,
  'network["native"](component.proxyLink(last_info, prox), function (json) {',
  'network["native"](component.proxyLink(last_info, prox), function onKodikLinks(json) {\n' +
  '                if (json && json.links && !json.uas_checked) return kodikQuality.upgrade(json, decode, onKodikLinks, function (u, ok, fail) {\n' +
  '                  kodikQuality.probe(component.proxyStream(component.fixLinkProtocol(u, prefer_http, true), \'kodik\'), ok, fail);\n' +
  '                });',
  'kodik getLinks callback');
// 5. Mark the version so it's clear in Lampa which build is installed.
out = out.replace(/var mod_version = '([^']+)';/, (_, v) => `var mod_version = '${v}+ua';`);
out = `// online_mod + UASerials | upstream: ${upstreamStamp} | built: ${new Date().toISOString()}\n` + out;

new Script(out, { filename: 'online_mod.js' }); // syntax check, throws on error

await mkdir(path('dist'), { recursive: true });
await writeFile(path('dist/online_mod.js'), out);
await cp(path('site'), path('dist'), { recursive: true });
console.log(`built dist/online_mod.js (${out.length} bytes, upstream "${upstreamStamp}")`);
