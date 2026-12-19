import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const path = (p) => new URL(p, new URL('..', import.meta.url));

// Bundles the crypto-js modules the source needs (and their deps) into one ES5 closure,
// exposed as UasCryptoJS. A small CommonJS loader stands in for require().
export async function bundleCrypto(entries) {
  const require = createRequire(import.meta.url);
  const dir = path('node_modules/crypto-js/');
  const mods = new Map();
  const visit = async (name) => {
    if (mods.has(name)) return;
    const code = await readFile(new URL(name + '.js', dir), 'utf8');
    mods.set(name, code);
    for (const m of code.matchAll(/require\("\.\/([a-z0-9-]+)"\)/g)) await visit(m[1]);
  };
  for (const e of entries) await visit(e);
  require.resolve('crypto-js/package.json'); // fail early if not installed
  const defs = [...mods].map(([n, c]) => `      ${JSON.stringify(n)}: function (module, exports, require) {\n${c}\n      }`).join(',\n');
  return `    // crypto-js 4.2.0 (MIT, https://github.com/brix/crypto-js): ${[...mods.keys()].join(', ')}
    var UasCryptoJS = (function () {
      var defs = {
${defs}
      };
      var cache = {};
      function req(p) {
        var n = p.replace('./', '');
        if (n === 'crypto') throw new Error('no native crypto');
        if (!cache[n]) {
          var m = { exports: {} };
          cache[n] = m;
          defs[n].call(m.exports, m, m.exports, req);
        }
        return cache[n].exports;
      }
      var C = req('./core');
      ${entries.map((e) => `req('./${e}');`).join(' ')}
      return C;
    })();
`;
}

