# lampa-uaserials

A Lampa (TV media app) plugin: the upstream **nb557 `online_mod.js`** with an extra **UASerials**
source (uaserials.com, Ukrainian dubs). Published at
`https://vadim-ushtanit.github.io/lampa-uaserials/online_mod.js`.

## Layout

| Path | What |
|---|---|
| `src/uaserials.js` | The UASerials source module. **ES5 only** (old TV browsers): no arrow functions, `let`/`const`, template strings, classes. |
| `src/catalog.js` | Catalogue: `Lampa.Api.sources.uaserials` (`category` = rows per section, `list` = paged section, `full` = open a card) + "UASerials" menu item. Appended after `src/uaserials.js`; started by a build patch right after upstream's `initMain();`. ES5. |
| `src/kodik.js` | `kodikQuality`: fix for upstream's **Kodik** source (relabel + probe hidden 720/1080 files). Hooked by a build patch into Kodik's `getLinks` callback (`function onKodikLinks`). ES5. |
| `scripts/build.mjs` | Downloads upstream `online_mod.js` (or takes a local path), inlines crypto-js + `src/uaserials.js` + `src/catalog.js` + `src/kodik.js` before `var Balancers = [{`, registers `uaserials` first, adds `+ua` to `mod_version`, syntax-checks, writes `dist/`. Fails loudly if the patch points move. |
| `scripts/crypto-bundle.mjs` | Bundles only the needed crypto-js 4.2.0 modules (MIT) into an ES5 closure exposed as `UasCryptoJS`. |
| `scripts/dev-proxy.mjs` | CORS proxy (upstream worker URL format `enc/<b64 prefix>/<rest>`, `param/Name=v/`), allowlist uaserials.com + tortuga.tw, also mirrors Lampa at `/lampa/`. Args: `[port] [host]`. |
| `mac/` | AppleScript control app for the Mac home-proxy service + `build-app.sh`. |
| `site/index.html` | GitHub Pages landing page. |
| `test/*.test.mjs` | `npm test` (node:test). Pure decoders are loaded by slicing `src/uaserials.js` between marker comments, so keep those comments (`// Decrypted tabs -> tortuga pages to load.`, `uaserials.initSettings`, `// Passphrase for the player blobs`, and in catalog.js `uaserials.SECTIONS =` / `// TMDB card -> uaserials page`) intact. `test/kodik.test.mjs` loads all of `src/kodik.js`. |

Upstream code is **not** stored here (upstream repo has no license). CI fetches it on every
build. For local builds keep a copy outside the repo, e.g. `git clone --depth 1 https://github.com/nb557/plugins ../plugins-ref`
then `node scripts/build.mjs ../plugins-ref/online_mod.js`.

## Commands

```bash
npm ci && npm test
node scripts/build.mjs                    # downloads upstream
npm run check-live                       # live end-to-end check against the real site (series + film)
```

CI (`.github/workflows/pages.yml`): on push to `main`, every 6 h, and manually. Runs `npm ci`,
`npm test`, build, deploys `dist/` to Pages. Node 24 in CI: `node --test` needs file globs, not a directory.

## How a title resolves (verified 2026-12-19)

1. Search: `GET https://uaserials.com/index.php?do=search&subaction=search&story=<q>`. Cards:
   `<a class="uas-card" href>` with `uas-card__title`, `uas-card__orig`, `uas-card__year`.
   The source searches the original title first, then the localized one; matches by title + year
   like upstream sources, else shows "similars".
2. Title page: `<player-control data-tag1='{"ciphertext","iv","salt"}' [data-tag2=…]>`.
   Decrypt: key = PBKDF2-SHA512(passphrase, hex salt, 999 iterations, 32 bytes), AES-256-CBC with
   hex iv, base64 ciphertext; strip backslashes, JSON.parse. Passphrase = the site's JS global
   `dd` = **`297796CCB81D255125`** (`uaserials.DEFAULT_KEY`; users can override in settings as
   `online_mod_uaserials_key`). It's assembled in the obfuscated `/templates/common/js/05d19326.min.js`
   (inside `if (control && control.dataset.tag1…)`). If decryption starts failing, the key rotated.
3. Decrypted: `[{tabName:'Плеєр', url:'https://tortuga.tw/embed/ID'|'…/vod/ID'}, {tabName:'Трейлер', …}]`. Trailer is skipped.
   Films with several tracks have `{tabName:'Плеєр', episodes:[{title:'1+1', url:'…/vod/5775'}, {title:'Дубляж', url}]}`
   instead of `url`: each entry is its own tortuga page, shown as a voice (`uaserials.playerTabs`).
4. tortuga page: `new TortugaCore({ file: "…", subtitle: "…", … })`. Field encoding: base64;
   byte 0 = marker m (varies per page); byte i ⊕ `(m + 13 + 7·(i−1)) & 255`; UTF-8.
   - Series (`embed/`): `file` = JSON `[{title:'Сезон 1', folder:[{title:'Серія 1', file:'{Voice}url(subtitle:[Label]url);{Voice2}url(subtitle:)'}]}]`.
   - Film (`vod/`): `file` = one HLS URL, `subtitle` = `[Label]url`.
5. Streams: `calypso.tortuga.tw/…/index.m3u8`, HLS, no encryption, **max 1080p** (no 2K/4K on the site).

## Catalogue (verified 2026-12-19)

- Sections `/series/ /films/ /cartoons/ /fcartoon/ /anime/`, paged `/<section>/page/N/`, 18 cards per page:
  `<div class="short-item">` → `a.short-img[href]`, `img[data-src]` (poster `/posters/<id>.jpg`),
  `.th-title`, `.th-title-oname`, optional `.short-label` ("1-3 сезон", "міні-серіал" → series; anime mixes both).
  Pager: `<div class="navigation">`, last number = total pages. No year on list cards.
- Title page has JSON-LD (`TVSeries`/`Movie`: name, alternateName, datePublished, genre, countryOfOrigin,
  description, image) and an `imdb.com/title/tt…` link.
- Opening a catalogue card (`full`): IMDb id → `Lampa.Api.sources.tmdb.get('find/tt…?external_source=imdb_id')`
  → `Lampa.Activity.replace` with the TMDB card, and `uaserials.remember()` stores `movie_<id>`/`tv_<id>` → page
  in `online_mod_uaserials_direct`, so the UASerials source plays that page without searching (`directLink`).
  No IMDb/TMDB match (or setting `online_mod_uaserials_catalog_tmdb` off) → a card built from the page.
  That fallback card must have `genres`, `production_companies` and `production_countries` arrays and a
  `title` even for series, or Lampa's card screen throws and spins forever.
- Card ids are `uas<site id>`; Lampa decides tv/movie by `original_name`.
- Settings: `online_mod_uaserials_catalog` (menu item, default on), `online_mod_uaserials_catalog_tmdb` (default on).

## CDN gotchas (cost hours to find)

- Stream links are bound to the **IP subnet** that fetched the tortuga page, with an expiry.
- tortuga's CDN returns **403 with no CORS header** if the request has a foreign `Origin`
  (or `Referer`). No Origin, or `Origin: https://tortuga.tw`, is fine. Browser hls.js always sends
  Origin, so web Lampa can't play direct. Native players (Android ExoPlayer) send none.
- So: with the proxy enabled, streams also go through the proxy (`streamUrl()`); setting
  `online_mod_uaserials_proxy_stream` (default on) can turn that off for home proxies.
- uaserials.com and tortuga pages send no CORS headers: the web/webOS/Tizen Lampa needs a proxy;
  the Android app doesn't.
- Lampa JSON-serializes play data: a playlist entry must never be the same object as the
  play item (circular structure → player never opens).

## Testing in Lampa

The browser pane blocks a public page (yumata.github.io) from calling localhost, so test on one
origin: run the dev proxy and open `http://127.0.0.1:<port>/lampa/`, install the plugin URL
(the local build is served at `http://127.0.0.1:<port>/dist/online_mod.js`, no-store, so a reload picks up
a rebuild; Lampa shows a third-party plugin disclaimer: accepting it needs the user's OK), then
Settings → Онлайн Мод → UASerials: proxy on, Proxy URL `http://127.0.0.1:<port>/`.
Lampa deep links (`?card=…`) don't open cards; use search (`form_input` on the textbox, then Enter).
Clicking list rows doesn't trigger play; press Enter on the focused row. Clicks on cards in a
`category_full` grid don't open them either: use arrow keys + Enter. The catalogue screen takes a few
seconds (5 section pages); don't mistake the empty background for a failure.
Check playback via `document.querySelector('video')` (`currentTime` advancing, `videoWidth`).

`.claude/launch.json` starts the repo's dev proxy on **8788**, because **8787 is taken by the
user's home proxy service** (below).

## Upstream Kodik quality (checked 2026-12-20)

Kodik's link API (the POST URL found in `app.player_single…js`) lists at most 240/360/480/720, and for many
films its "720" points at **`…/480.mp4:hls:manifest.m3u8`**. The CDN (`*.solodcdn.com`) path is signed per
directory + expiry, not per file, so `720.mp4` / `1080.mp4` in the same directory work when the file exists
(checked by decoding the H.264 SPS of segments: real 1280×536 / 1920×804). Missing files → HTTP 500; 2160 never
exists. Series/anime checked (Squid Game, Frieren) have a real 720 and no 1080. The CDN sends CORS headers, even for
Origin lampa.mx. `kodikQuality.upgrade` relabels each key to the file it points at and probes only qualities above
the top one (≤ 2 playlist requests, 8 s cap). In a desktop browser the kodikplayer.com page has no CORS, so web
testing needs Settings → Kodik proxy on (upstream's public cors worker); the TV doesn't.

## Upstream CDNVideoHub on webOS (checked 2026-12-19)

"Unable to get a link" on the TV is upstream behaviour, not ours. `plapi.cdnvideohub.com/api/v1/player/sv/playlist`
answers any origin, but `…/sv/video/<vkId>?vt=…` returns **403 when Origin or Referer is `lampa.mx`, or when
both are missing** (any other origin, even example.com, gets 200). Upstream sends Origin/Referer
`b1.loftfilm3.link` only on Android; its `online_mod_proxy_cdnvideohub` is forced off at startup and only has
a proxy in the author's debug mode. Stream files (`*.okcdn.ru`, mp4 + HLS) play fine without Origin
(mp4 with Origin lampa.mx → 400, but `<video src>` sends none). So only the link call would need a proxy.

## User's setup

- GitHub: `vadim-ushtanit/lampa-uaserials` (public; Pages from Actions). `gh` has `workflow` scope.
- Target device: **LG TV (webOS)**. Tested by the user 2026-12-19: plugin installed from the Pages URL,
  **UASerials works on the TV with the proxy off** (catalogue, cards, playback), so that webOS Lampa doesn't
  enforce CORS and its player fetches tortuga streams without a foreign Origin. Optional home proxy = the user's Mac:
  launch agent `~/Library/LaunchAgents/com.lampa-uaserials.proxy.plist` runs
  `/usr/local/bin/node ~/Library/Application Support/lampa-uaserials-proxy/proxy.mjs 8787 0.0.0.0`
  (a **copy** of `scripts/dev-proxy.mjs`: re-copy it there and restart after changing the proxy),
  log `~/Library/Logs/lampa-uaserials-proxy.log`. TV Proxy URL `http://192.168.1.100:8787/` (DHCP, may change).
  Control app: `~/Applications/Lampa UASerials Proxy.app` (rebuild with `mac/build-app.sh`).
- New UI strings so far are English in settings and the site's own Ukrainian section names; the user
  hasn't said which UI language they want.
- Content is very likely unlicensed (e.g. Netflix shows); the user knows; personal use.
