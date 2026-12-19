    // ===== UASerials source (lampa-uaserials) =====
    // Injected into upstream online_mod.js by scripts/build.mjs.
    // Contract (same as every other online_mod source):
    //   new uaserials(component, object, config) -> { search, extendChoice, reset, filter, destroy }
    // Must stay ES5: Lampa runs on old TV browsers.
    function uaserials(component, _object, config) {
      var network = new Lampa.Reguest();
      var object = _object;
      var select_title = '';
      var page_title = '';
      var extract = null; // { seasons: [...], movies: [...] }
      var host = 'https://uaserials.com';
      var ref = host + '/';
      var user_agent = Utils.baseUserAgent();
      var headers = Lampa.Platform.is('android') ? {
        'Origin': host,
        'Referer': ref,
        'User-Agent': user_agent
      } : {};
      var filter_items = {};
      var choice = {
        season: 0,
        voice: 0
      };

      // uaserials.com sends no CORS headers, so outside the Android app
      // requests must go through a proxy (e.g. your own deploy of upstream cloudflare_worker.js).
      var prox = uaserials.proxyUrl();

      function request(url, onSuccess, onError) {
        network.clear();
        network.timeout(15000);
        network["native"](component.proxyLink(url, prox), function (str) {
          onSuccess((str || '') + '');
        }, function (a, c) {
          if (onError) onError(a, c);else component.empty(network.errorDecode(a, c));
        }, false, {
          dataType: 'text',
          headers: headers
        });
      }

      function stripTags(str) {
        return (str || '').replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#039;/g, "'").trim();
      }

      // Parses the search page: <a class="uas-card" href="..."> ... title / orig / year ... </a>
      function parseSearch(str) {
        var cards = [];
        var re = /<a class="uas-card" href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
        var m;

        while ((m = re.exec(str)) !== null) {
          var body = m[2];
          var title = body.match(/<span class="uas-card__title">([\s\S]*?)<\/span>/);
          var orig = body.match(/<span class="uas-card__orig">([\s\S]*?)<\/span>/);
          var year = body.match(/<span class="uas-card__year">\s*(\d{4})/);
          var poster = body.match(/data-src="([^"]+)"/);
          cards.push({
            link: m[1],
            title: stripTags(title && title[1]),
            orig_title: stripTags(orig && orig[1]),
            year: year ? parseInt(year[1]) : 0,
            img: poster ? component.fixLink(poster[1], ref) : ''
          });
        }

        return cards;
      }

      this.search = function (_object, kinopoisk_id, data) {
        var _this = this;

        object = _object;
        select_title = object.search || object.movie.title;
        if (this.wait_similars && data && data[0].is_similars) return getPage(data[0]);
        // Opened from the UASerials catalogue: play that exact page, no search needed.
        var direct = !object.clarification && uaserials.directLink(object.movie);
        if (direct) return getPage({
          link: direct,
          title: object.movie.title || object.movie.name
        });
        var search_date = object.search_date || !object.clarification && (object.movie.release_date || object.movie.first_air_date || object.movie.last_air_date) || '0000';
        var search_year = parseInt((search_date + '').slice(0, 4));
        var orig_titles = [];

        if (object.movie.alternative_titles && object.movie.alternative_titles.results) {
          orig_titles = object.movie.alternative_titles.results.map(function (t) {
            return t.title;
          });
        }

        if (object.movie.original_title) orig_titles.push(object.movie.original_title);
        if (object.movie.original_name) orig_titles.push(object.movie.original_name);

        var display = function display(items) {
          if (!items.length) return component.emptyForQuery(select_title);
          var cards = items;
          var is_sure = false;

          if (orig_titles.length) {
            var tmp = cards.filter(function (c) {
              return component.containsAnyTitle([c.orig_title, c.title], orig_titles);
            });

            if (tmp.length) {
              cards = tmp;
              is_sure = true;
            }
          }

          if (select_title) {
            var _tmp = cards.filter(function (c) {
              return component.containsAnyTitle([c.title, c.orig_title], [select_title]);
            });

            if (_tmp.length) {
              cards = _tmp;
              is_sure = true;
            }
          }

          if (cards.length > 1 && search_year) {
            var _tmp2 = cards.filter(function (c) {
              return c.year == search_year;
            });

            if (!_tmp2.length) _tmp2 = cards.filter(function (c) {
              return c.year && c.year > search_year - 2 && c.year < search_year + 2;
            });
            if (_tmp2.length) cards = _tmp2;
          }

          if (cards.length == 1 && is_sure) {
            if (search_year && cards[0].year) {
              is_sure = cards[0].year > search_year - 2 && cards[0].year < search_year + 2;
            }

            if (is_sure) {
              is_sure = false;
              if (orig_titles.length) is_sure |= component.equalAnyTitle([cards[0].orig_title, cards[0].title], orig_titles);
              if (select_title) is_sure |= component.equalAnyTitle([cards[0].title, cards[0].orig_title], [select_title]);
            }
          }

          if (cards.length == 1 && is_sure) getPage(cards[0]);else {
            _this.wait_similars = true;
            items.forEach(function (c) {
              c.is_similars = true;
            });
            component.similars(items);
            component.loading(false);
          }
        };

        var query = function query(text, callback) {
          var url = host + '/index.php?do=search&subaction=search&story=' + encodeURIComponent(component.cleanTitle(text));
          request(url, function (str) {
            callback(parseSearch(str.replace(/\n/g, ' ')));
          });
        };

        // Original (usually English) title first: it matches best. Fall back to the localized title.
        var first = !object.clarification && orig_titles.length ? orig_titles[orig_titles.length - 1] : select_title;
        query(first, function (items) {
          if (items.length || first === select_title) display(items);else query(select_title, display);
        });
      };

      function getPage(card) {
        page_title = card.title || card.orig_title || select_title;
        request(component.fixLink(card.link, ref), function (str) {
          parsePage(str.replace(/\n/g, ' '));
        });
      }

      // The title page holds <player-control data-tag1='{"ciphertext","iv","salt"}' [data-tag2=...]>.
      // Decrypted: [{ tabName: 'Плеєр', url: 'https://tortuga.tw/embed/159' }, { tabName: 'Трейлер', url: ... }].
      // The tortuga page then carries the actual playlist (see uaserials.parseTortugaPage).
      function parsePage(str) {
        var tags = [];
        var re = /data-tag\d+='(\{[^']*\})'/g;
        var m;

        while ((m = re.exec(str)) !== null) {
          try {
            tags.push(JSON.parse(m[1]));
          } catch (e) {}
        }

        if (!tags.length) return component.empty('UASerials: плеєр не знайдено');
        var tabs = [];

        try {
          tags.forEach(function (tag) {
            tabs = tabs.concat(JSON.parse(uaserials.decryptTag(uaserials.passphrase(), tag).replace(/\\/g, '')));
          });
        } catch (e) {
          return component.empty('UASerials: не вдалося розшифрувати плеєр (ключ змінився?)');
        }

        var players = uaserials.playerTabs(tabs);
        if (!players.length) return component.emptyForQuery(select_title);
        extract = {
          seasons: [],
          movies: []
        };

        var next = function next(i) {
          if (i >= players.length) {
            if (extract.seasons.length || extract.movies.length) {
              component.loading(false);
              filter();
              append(filtred());
            } else component.emptyForQuery(select_title);

            return;
          }

          request(component.fixLink(players[i].url, ref), function (html) {
            var res = uaserials.parseTortugaPage(html, players.length > 1 ? players[i].tabName : '');
            extract.seasons = extract.seasons.concat(res.seasons);
            extract.movies = extract.movies.concat(res.movies);
            next(i + 1);
          }, function () {
            next(i + 1);
          });
        };

        next(0);
      }

      function voicesOf(season) {
        var names = [];
        (season && season.episodes || []).forEach(function (ep) {
          ep.sounds.forEach(function (s) {
            if (names.indexOf(s.title) === -1) names.push(s.title);
          });
        });
        return names;
      }

      this.extendChoice = function (saved) {
        Lampa.Arrays.extend(choice, saved, true);
      };

      this.reset = function () {
        component.reset();
        choice = {
          season: 0,
          voice: 0
        };
        filter();
        append(filtred());
        component.saveChoice(choice);
      };

      this.filter = function (type, a, b) {
        choice[a.stype] = b.index;
        if (a.stype == 'season') choice.voice = 0;
        component.reset();
        filter();
        append(filtred());
        component.saveChoice(choice);
      };

      this.destroy = function () {
        network.clear();
        extract = null;
      };

      function filter() {
        filter_items = {
          season: extract ? extract.seasons.map(function (s) {
            return s.title;
          }) : [],
          voice: []
        };
        if (choice.season >= filter_items.season.length) choice.season = 0;
        filter_items.voice = extract ? voicesOf(extract.seasons[choice.season]) : [];
        if (choice.voice >= filter_items.voice.length) choice.voice = 0;
        component.filter(filter_items, choice);
      }

      function filtred() {
        if (!extract) return [];

        if (extract.seasons.length) {
          var season = extract.seasons[choice.season];
          var voice = voicesOf(season)[choice.voice];
          return season.episodes.map(function (ep) {
            var s = ep.sounds.filter(function (x) {
              return x.title === voice;
            })[0] || ep.sounds[0];
            return {
              title: ep.title,
              quality: '',
              info: s.title ? ' / ' + s.title : '',
              file: s.url,
              subtitles: s.subtitles
            };
          });
        }

        return extract.movies.map(function (mv) {
          return {
            title: mv.title || select_title,
            quality: '',
            info: '',
            file: mv.url,
            subtitles: mv.subtitles
          };
        });
      }

      // tortuga's CDN answers 403 to any request with a foreign Origin header, which every
      // browser XHR player (hls.js) sends. Native players (Android) send none and play direct.
      // With the proxy enabled, route streams through it too: it sends no Origin, and it is
      // the same IP that fetched the tortuga page (links are bound to that IP's subnet).
      // Relative playlist/segment paths resolve under the proxied URL, so no rewriting needed.
      // With a home proxy (same public IP as the TV) and a native player, streams can go direct:
      // setting online_mod_uaserials_proxy_stream = false.
      function streamUrl(url) {
        var viaProxy = Lampa.Storage.field('online_mod_uaserials_proxy_stream') !== false;
        return prox && viaProxy && url ? component.proxyLink(url, prox) : url;
      }

      function toPlay(element, title) {
        return {
          url: streamUrl(element.file),
          subtitles: element.subtitles ? element.subtitles.map(function (s) {
            return {
              label: s.label,
              url: streamUrl(s.url)
            };
          }) : false,
          timeline: element.timeline,
          title: title
        };
      }

      function append(items) {
        component.reset();
        var viewed = Lampa.Storage.cache('online_view', 5000, []);
        items.forEach(function (element) {
          var hash = Lampa.Utils.hash(object.movie.original_title + page_title + element.title);
          var view = Lampa.Timeline.view(hash);
          var item = Lampa.Template.get('online_mod', element);
          element.timeline = view;
          item.append(Lampa.Timeline.render(view));
          if (Lampa.Timeline.details) item.find('.online__quality').append(Lampa.Timeline.details(view, ' / '));
          if (viewed.indexOf(hash) !== -1) item.append('<div class="torrent-item__viewed">' + Lampa.Template.get('icon_star', {}, true) + '</div>');
          item.on('hover:enter', function () {
            if (!element.file) return Lampa.Noty.show(Lampa.Lang.translate('online_mod_nolink'));
            if (object.movie.id) Lampa.Favorite.add('history', object.movie, 100);
            var series = !!extract.seasons.length;
            var first = toPlay(element, series ? element.title : select_title);
            // Playlist entries must be separate objects from `first`: Lampa JSON-serializes the
            // play data, and first.playlist containing first itself is a circular structure.
            var playlist = series ? items.map(function (elem) {
              return toPlay(elem, elem.title);
            }) : [toPlay(element, select_title)];
            if (playlist.length > 1) first.playlist = playlist;
            Lampa.Player.play(first);
            Lampa.Player.playlist(playlist);

            if (viewed.indexOf(hash) == -1) {
              viewed.push(hash);
              item.append('<div class="torrent-item__viewed">' + Lampa.Template.get('icon_star', {}, true) + '</div>');
              Lampa.Storage.set('online_view', viewed);
            }
          });
          component.append(item);
          component.contextmenu({
            item: item,
            view: view,
            viewed: viewed,
            hash_file: hash,
            file: function file(call) {
              call({
                file: element.file,
                quality: false,
                subtitles: element.subtitles
              });
            }
          });
        });
        component.start(true);
      }
    }

    // Passphrase for the player blobs (the site's `dd`). Can be overridden in settings
    // (online_mod_uaserials_key) if the site rotates it, without a new build.
    // uaserials.com sends no CORS headers, so outside the Android app
    // requests must go through a proxy (e.g. your own deploy of upstream cloudflare_worker.js).
    uaserials.proxyUrl = function () {
      if (Lampa.Storage.field('online_mod_proxy_uaserials') !== true) return '';
      var url = (Lampa.Storage.get('online_mod_uaserials_proxy_url', '') || '') + '';
      if (url && url.charAt(url.length - 1) !== '/') url += '/';
      return url;
    };

    uaserials.DEFAULT_KEY = '297796CCB81D255125';

    uaserials.passphrase = function () {
      return (Lampa.Storage.get('online_mod_uaserials_key', '') || '') + '' || uaserials.DEFAULT_KEY;
    };

    uaserials.decryptTag = function (pass, tag) {
      var C = UasCryptoJS;
      var key = C.PBKDF2(pass, C.enc.Hex.parse(tag.salt), {
        hasher: C.algo.SHA512,
        keySize: 8,
        iterations: 999
      });
      return C.AES.decrypt(tag.ciphertext, key, {
        iv: C.enc.Hex.parse(tag.iv)
      }).toString(C.enc.Utf8);
    };

    // Decrypted tabs -> tortuga pages to load. A tab is either { tabName, url } or, for films with
    // several tracks, { tabName, episodes: [{ title: '1+1', url }, { title: 'Дубляж', url }] }.
    uaserials.playerTabs = function (tabs) {
      var players = [];
      (tabs || []).forEach(function (t) {
        if (!t || t.disabled || /Трейлер/i.test(t.tabName || '')) return;
        if (t.url) players.push({
          tabName: t.tabName || '',
          url: t.url
        });
        (t.episodes || []).forEach(function (ep) {
          if (ep && ep.url) players.push({
            tabName: ep.title || t.tabName || '',
            url: ep.url
          });
        });
      });
      return players;
    };

    // tortuga.tw TortugaCore fields (file, poster, subtitle, ...): base64; byte 0 is a marker m,
    // then each byte i is XORed with (m + 13 + 7 * i) & 255; the result is UTF-8. Plain URLs pass through.
    uaserials.decodeTortuga = function (str) {
      if (!str) return '';
      if (/^https?:\/\//.test(str)) return str;
      var bin;
      var b64 = str.replace(/=+$/, '');

      try {
        bin = atob(b64 + '===='.slice(0, (4 - b64.length % 4) % 4));
      } catch (e) {
        return '';
      }

      if (!bin.length) return '';
      var k0 = bin.charCodeAt(0) + 13;
      var out = '';

      for (var i = 1; i < bin.length; i++) {
        out += String.fromCharCode(bin.charCodeAt(i) ^ k0 + 7 * (i - 1) & 255);
      }

      try {
        return decodeURIComponent(escape(out));
      } catch (e) {
        return out;
      }
    };

    // PlayerJS subtitle list: "[Label]url,[Label2]url2" -> [{ label, url }] or false
    uaserials.parseSubtitles = function (str) {
      if (!str) return false;
      var list = str.split(',').map(function (part) {
        var m = part.match(/^\s*\[([^\]]*)\](.+)$/);
        return m ? {
          label: m[1],
          url: m[2].trim()
        } : {
          label: '',
          url: part.trim()
        };
      }).filter(function (s) {
        return /^https?:\/\//.test(s.url);
      });
      return list.length ? list : false;
    };

    // PlayerJS voices: "{Voice}url(subtitle:[Label]url);{Voice2}url2(subtitle:)" or a bare url.
    // -> [{ title, url, subtitles }]
    uaserials.parseVoices = function (str, fallbackTitle, fallbackSubs) {
      if (!str) return [];

      if (str.charAt(0) !== '{') {
        return [{
          title: fallbackTitle || '',
          url: str.trim(),
          subtitles: uaserials.parseSubtitles(fallbackSubs)
        }];
      }

      return str.split(';').map(function (part) {
        var m = part.match(/^\s*\{([^}]*)\}(.*?)(?:\(subtitle:(.*)\))?\s*$/);
        return m ? {
          title: m[1],
          url: m[2].trim(),
          subtitles: uaserials.parseSubtitles(m[3])
        } : null;
      }).filter(function (v) {
        return v && /^https?:\/\//.test(v.url);
      });
    };

    // tortuga.tw page (embed/ID for series, vod/ID for films) -> { seasons, movies }
    //   series: file = JSON [{ title: 'Сезон 1', folder: [{ title: 'Серія 1', file: '{Voice}url(subtitle:..);..' }] }]
    //   film:   file = url (or voices string), subtitle = "[Label]url"
    uaserials.parseTortugaPage = function (html, tabName) {
      var res = {
        seasons: [],
        movies: []
      };
      var field = function field(name) {
        var m = html.match(new RegExp('\\b' + name + '\\s*:\\s*"([^"]*)"'));
        return m ? uaserials.decodeTortuga(m[1]) : '';
      };
      var file = field('file');
      if (!file) return res;

      if (file.charAt(0) === '[') {
        var list;

        try {
          list = JSON.parse(file);
        } catch (e) {
          return res;
        }

        list.forEach(function (season) {
          res.seasons.push({
            title: (season.title || 'Сезон ' + (season.season || season.number || '')) + (tabName ? ' (' + tabName + ')' : ''),
            episodes: (season.folder || []).map(function (ep) {
              return {
                title: ep.title || 'Серія ' + (ep.number || ''),
                sounds: uaserials.parseVoices(ep.file || '', tabName)
              };
            }).filter(function (ep) {
              return ep.sounds.length;
            })
          });
        });
      } else {
        uaserials.parseVoices(file, tabName, field('subtitle')).forEach(function (v) {
          res.movies.push(v);
        });
      }

      return res;
    };

    uaserials.initSettings = function () {
      var balanser_name = 'UASerials';
      var component_name = 'online_mod_uaserials';
      if (Lampa.SettingsApi.getComponent(component_name)) return;
      var icon = "<svg><use xlink:href=\"#sprite-settings\"></use></svg>";
      Lampa.SettingsApi.addComponent({
        component: component_name,
        icon: icon,
        name: balanser_name
      });
      Lampa.SettingsApi.addParam({
        component: 'online_mod',
        param: {
          name: component_name + '_settings',
          type: 'button'
        },
        field: {
          name: "<div class=\"settings-folder\" style=\"padding:0!important\"><div style=\"width:1.8em;height:1.3em;padding-right:.5em\">" + icon + "</div><div style=\"font-size:1.3em\">" + balanser_name + "</div></div>"
        },
        onChange: function onChange() {
          Lampa.Settings.create(component_name, {
            onBack: function onBack() {
              Lampa.Settings.create('online_mod');
            }
          });
        }
      });
      Lampa.SettingsApi.addParam({
        component: component_name,
        param: {
          name: 'online_mod_proxy_uaserials',
          type: 'trigger',
          "default": false
        },
        field: {
          name: Lampa.Lang.translate('online_mod_proxy_balanser') + ' ' + balanser_name
        }
      });
      Lampa.SettingsApi.addParam({
        component: component_name,
        param: {
          name: 'online_mod_uaserials_proxy_url',
          type: 'input',
          values: '',
          placeholder: 'https://your-worker.workers.dev/',
          "default": ''
        },
        field: {
          name: 'Proxy URL',
          description: 'CORS proxy for uaserials.com (not needed in the Android app)'
        }
      });
      Lampa.SettingsApi.addParam({
        component: component_name,
        param: {
          name: 'online_mod_uaserials_proxy_stream',
          type: 'trigger',
          "default": true
        },
        field: {
          name: 'Stream video through proxy',
          description: 'Needed for browsers and remote proxies. With a home proxy you can turn it off to play direct'
        }
      });
      Lampa.SettingsApi.addParam({
        component: component_name,
        param: {
          name: 'online_mod_uaserials_catalog',
          type: 'trigger',
          "default": true
        },
        field: {
          name: 'Catalogue in the menu',
          description: 'Adds UASerials to the side menu (takes effect after restarting Lampa)'
        }
      });
      Lampa.SettingsApi.addParam({
        component: component_name,
        param: {
          name: 'online_mod_uaserials_catalog_tmdb',
          type: 'trigger',
          "default": true
        },
        field: {
          name: 'Open catalogue titles as TMDB cards',
          description: 'Full Lampa card with all sources. Off: a simple card from uaserials only'
        }
      });
      Lampa.SettingsApi.addParam({
        component: component_name,
        param: {
          name: 'online_mod_uaserials_key',
          type: 'input',
          values: '',
          placeholder: '',
          "default": ''
        },
        field: {
          name: 'Player key',
          description: 'Override only if the built-in key stops working'
        }
      });
    };

    uaserials.hideSettings = function (body) {
      $('[data-component="online_mod_uaserials"]', body).hide();
    };
    // ===== end UASerials source =====

