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
| Films: one HLS link + subtitles | done |

How a title resolves: uaserials page → decrypted tabs (`Плеєр` → `tortuga.tw/embed/ID` for series,
`tortuga.tw/vod/ID` for films; `Трейлер` is skipped) → the tortuga page's `file` field → for series a
JSON playlist whose episodes list voices as `{Voice}url(subtitle:[Label]url);…`.

Stream links carry an IP subnet and an expiry, so the device that plays must be the one that
fetched the tortuga page (fine on Android; a proxy's IP would get baked in). The HLS itself
allows cross-origin playback and has no encryption.

Tests: `npm test`.

## Network

uaserials.com sends no CORS headers. The Android Lampa app can request it directly. Browser,
webOS and Tizen builds need a proxy: deploy upstream's `cloudflare_worker.js` to your own
Cloudflare account, then in Lampa → Settings → Online → UASerials turn on the proxy and set
its URL.

For local testing in a browser there is `node scripts/dev-proxy.mjs 8787` (forwards only to
uaserials.com and tortuga.tw); set the proxy URL to `http://127.0.0.1:8787/`.
