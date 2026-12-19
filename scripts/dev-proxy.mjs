// Local CORS proxy for testing the plugin in Lampa's web version (browser blocks uaserials.com
// and tortuga.tw pages cross-origin). Understands the same URL format as upstream's
// cloudflare_worker.js ("enc/<base64 prefix>/<rest>", "param/Name=value/").
// Only forwards to uaserials.com and tortuga.tw. Listens on 127.0.0.1 unless a host is given:
// use 0.0.0.0 to serve other devices on your home network (e.g. a TV) as a home proxy.
// It also mirrors Lampa's web build at /lampa/ (from yumata.github.io/lampa/), so Lampa and the
// proxy share one origin; browsers that block public pages from calling localhost still work.
// Usage: node scripts/dev-proxy.mjs [port] [host]      (or PORT / HOST env vars)
//   local test: open http://127.0.0.1:<port>/lampa/ and set Proxy URL to http://127.0.0.1:<port>/
//   unpublished build: after `node scripts/build.mjs`, install http://127.0.0.1:<port>/dist/online_mod.js
//   home proxy: node scripts/dev-proxy.mjs 8787 0.0.0.0, set Proxy URL on the TV to http://<this machine's LAN IP>:8787/
import http from 'node:http';
import os from 'node:os';
import { readFile } from 'node:fs/promises';

const port = Number(process.argv[2] || process.env.PORT || 8787);
const host = process.argv[3] || process.env.HOST || '127.0.0.1';
const ALLOWED = /(^|\.)(uaserials\.com|tortuga\.tw)$/;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

function parseTarget(path) {
  let api = path.replace(/^\/+/, '');
  const headers = {};
  for (;;) {
    if (api.startsWith('param/')) {
      api = api.slice(6);
      const i = api.indexOf('/');
      const p = i === -1 ? api : api.slice(0, i);
      api = i === -1 ? '' : api.slice(i + 1);
      const eq = p.indexOf('=');
      if (eq !== -1) headers[decodeURIComponent(p.slice(0, eq))] = decodeURIComponent(p.slice(eq + 1));
    } else if (api.startsWith('enc/')) {
      api = api.slice(4);
      const i = api.indexOf('/');
      api = i === -1 ? atob(decodeURIComponent(api)) : atob(decodeURIComponent(api.slice(0, i))) + api.slice(i + 1);
    } else break;
  }
  return { url: new URL(api), headers };
}

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Private-Network': 'true',
};

async function mirrorLampa(req, res) {
  const url = new URL(req.url.replace(/^\/lampa\/?/, ''), 'https://yumata.github.io/lampa/');
  if (url.hostname !== 'yumata.github.io' || !url.pathname.startsWith('/lampa/')) return res.writeHead(400).end();
  try {
    const up = await fetch(url, { headers: { 'User-Agent': UA } });
    const body = Buffer.from(await up.arrayBuffer());
    res.writeHead(up.status, { 'Content-Type': up.headers.get('content-type') || 'application/octet-stream' }).end(body);
  } catch (e) {
    res.writeHead(502, { 'Content-Type': 'text/plain' }).end('lampa mirror error: ' + e.message);
  }
}

http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') return res.writeHead(204, cors).end();
  if (req.url === '/lampa') return res.writeHead(302, { Location: '/lampa/' }).end();
  if (req.url.startsWith('/lampa/')) return mirrorLampa(req, res);
  if (req.url.split('?')[0] === '/dist/online_mod.js') {
    // The local build, when this runs from the repo (the home proxy copy has no dist/ next to it).
    return readFile(new URL('../dist/online_mod.js', import.meta.url))
      .then((body) => res.writeHead(200, { ...cors, 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'no-store' }).end(body))
      .catch(() => res.writeHead(404, cors).end());
  }
  let target;
  try {
    target = parseTarget(req.url);
    if (!/^https?:$/.test(target.url.protocol) || !ALLOWED.test(target.url.hostname)) throw new Error('host not allowed');
  } catch (e) {
    res.writeHead(400, { ...cors, 'Content-Type': 'text/plain' }).end('bad target: ' + e.message);
    return;
  }
  try {
    const up = await fetch(target.url, { headers: { 'User-Agent': UA, ...target.headers }, redirect: 'follow' });
    const body = Buffer.from(await up.arrayBuffer());
    console.log(up.status, target.url.href.slice(0, 120));
    res.writeHead(up.status, { ...cors, 'Content-Type': up.headers.get('content-type') || 'text/plain' }).end(body);
  } catch (e) {
    console.log('ERR', target.url.href.slice(0, 120), e.message);
    res.writeHead(502, { ...cors, 'Content-Type': 'text/plain' }).end('upstream error: ' + e.message);
  }
}).listen(port, host, () => {
  const addrs = host === '0.0.0.0'
    ? Object.values(os.networkInterfaces()).flat().filter((a) => a && a.family === 'IPv4' && !a.internal).map((a) => a.address)
    : [host];
  console.log(`proxy listening on ${host}:${port}`);
  for (const a of addrs) console.log(`  Proxy URL for Lampa: http://${a}:${port}/`);
});
