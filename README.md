# lampa-uaserials

A [Lampa](https://github.com/yumata/lampa) plugin: the latest
[nb557 `online_mod.js`](https://github.com/nb557/plugins) with an extra **UASerials** source
(https://uaserials.com).

**Install in Lampa:** Settings → Extensions → Add plugin →
`https://vadim-ushtanit.github.io/lampa-uaserials/online_mod.js`

Install it **instead of** the original online_mod, not next to it: both use the same
component and settings names.

## How it works

This repo doesn't store upstream code. `scripts/build.mjs`:

1. downloads the current `online_mod.js` from `nb557/plugins`,
2. inserts `src/uaserials.js` before the `Balancers` registry and registers it first in the list,
3. adds `+ua` to the version shown in Lampa and syntax-checks the result,
4. writes `dist/online_mod.js` + `dist/index.html`.

GitHub Actions (`.github/workflows/pages.yml`) runs the build on every push and every 6 hours,
then deploys `dist/` to GitHub Pages. That's how upstream fixes get picked up automatically.
If upstream changes the code around the patch point, the build fails loudly and the last good
version stays live.

Build locally:

```bash
node scripts/build.mjs                       # downloads upstream
node scripts/build.mjs path/to/online_mod.js # or use a local copy
```

## Status

| Part | State |
|---|---|
| Search on uaserials.com (original title, then localized) | done |
| Matching to the Lampa card (title + year), "similar" list otherwise | done |
| Decrypt `player-control` blob: PBKDF2-SHA512 (999) + AES-CBC, bundled crypto-js | done, tested |
| Player passphrase (`uaserials.DEFAULT_KEY`, overridable in settings) | done |
| tortuga.tw page → playlist: base64, byte 0 = marker m, XOR `(m + 13 + 7*i)` | done, tested |
| Series: seasons → episodes → voices (direct HLS + VTT subtitles) | done |
| Films: one HLS link + subtitles; multi-track films (1+1 / Дубляж …) as voices | done |
| Catalogue in the menu: sections → paged lists → TMDB card (via IMDb id) that plays the exact page | done |
| Upstream Kodik: real 720/1080 files that Kodik's API hides (many films; series stay 720) | done |

How a title resolves: uaserials page → decrypted tabs (`Плеєр` → `tortuga.tw/embed/ID` for series,
`tortuga.tw/vod/ID` for films; `Трейлер` is skipped) → the tortuga page's `file` field → for series a
JSON playlist whose episodes list voices as `{Voice}url(subtitle:[Label]url);…`.

Stream links carry an IP subnet and an expiry, and tortuga's CDN returns 403 to any request with
a foreign `Origin` header (every browser XHR player sends one; native players such as Android's
send none). So: without a proxy, streams play direct (Android). With the proxy enabled, streams
are played through the proxy too: it sends no Origin and has the IP the link was issued to.
Mind that this sends video traffic through your proxy. The HLS itself has no encryption.

Tests: `npm test`.

## Network

uaserials.com sends no CORS headers. The Android Lampa app can request it directly. Browser,
webOS and Tizen builds need a proxy: deploy upstream's `cloudflare_worker.js` to your own
Cloudflare account, then in Lampa → Settings → Online → UASerials turn on the proxy and set
its URL.

### Home proxy (recommended for TVs)

Run the proxy on any always-on machine at home, so the TV and the proxy share one public IP
and video never leaves your network:

```bash
node scripts/dev-proxy.mjs 8787 0.0.0.0
```

It prints the URL to enter on the TV (Lampa → Settings → Онлайн Мод → UASerials → Proxy URL,
e.g. `http://192.168.1.100:8787/`). It forwards only to uaserials.com and tortuga.tw. With a home
proxy you can try turning off "Stream video through proxy" so the TV plays streams directly.

For browser testing the same script serves Lampa at `http://127.0.0.1:8787/lampa/`.

On a Mac the proxy can run as a login service (launch agent `com.lampa-uaserials.proxy`), and
`mac/build-app.sh` builds **Lampa UASerials Proxy.app** into `~/Applications`: a small control
app showing whether the proxy is running and the URL to enter on the TV, with Start / Stop /
Restart / Copy TV address / Open log.
