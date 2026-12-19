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
| Title page fetch, player blob extraction | done |
| Decrypt `player-control` blob: PBKDF2-SHA512 (999) + AES-CBC, bundled crypto-js | done, tested |
| Passphrase for that blob | **missing**: `uaserials.DEFAULT_KEY` is empty |
| Seasons / voices filters, episode list, lazy playlist | done (untested against real data) |
| Decode tortuga.tw `file` / `subtitle` (base64, XOR `0x5f + 7*i`) → HLS + VTT | done, tested |

Stream links carry an IP subnet and an expiry, so the device that plays must be the one that
fetched the tortuga page (fine on Android; a proxy's IP would get baked in). The HLS itself
allows cross-origin playback and has no encryption.

Tests: `npm test`.

## Network

uaserials.com sends no CORS headers. The Android Lampa app can request it directly. Browser,
webOS and Tizen builds need a proxy: deploy upstream's `cloudflare_worker.js` to your own
Cloudflare account, then in Lampa → Settings → Online → UASerials turn on the proxy and set
its URL.
