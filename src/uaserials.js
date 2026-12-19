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
      function getProxy() {
        if (Lampa.Storage.field('online_mod_proxy_uaserials') !== true) return '';
        var url = (Lampa.Storage.get('online_mod_uaserials_proxy_url', '') || '') + '';
        if (url && url.charAt(url.length - 1) !== '/') url += '/';
        return url;
      }

      var prox = getProxy();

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
      // Each tag is CryptoJS AES-CBC; key = PBKDF2-SHA512(passphrase, hex salt, 999 iterations, 256 bit).
      // Decrypted: [{ tabName, url } | { tabName, seasons: [{ title, episodes: [{ title, sounds: [{ title, source: { url } }] }] }] }
      //            | { tabName, episodes: [...] }]; every leaf url is a tortuga.tw player page.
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
        var pass = uaserials.passphrase();
        if (!pass) return component.empty('UASerials: не задано ключ розшифрування (Налаштування → Онлайн → UASerials)');
        var tabs = [];

        try {
          tags.forEach(function (tag) {
            tabs = tabs.concat(JSON.parse(uaserials.decryptTag(pass, tag).replace(/\\/g, '')));
          });
        } catch (e) {
          return component.empty('UASerials: не вдалося розшифрувати плеєр (ключ змінився?)');
        }

        extract = buildTree(tabs);

        if (extract.seasons.length || extract.movies.length) {
          component.loading(false);
          filter();
          append(filtred());
        } else component.emptyForQuery(select_title);
      }

      // Normalizes the player tabs into { seasons: [{ title, episodes: [{ title, sounds: [{ title, url }] }] }], movies: [{ title, url }] }
      function buildTree(tabs) {
        var tree = {
          seasons: [],
          movies: []
        };

        function sounds(ep, tabName) {
          var list = ep.sounds && ep.sounds.length ? ep.sounds : [{
            title: tabName,
            source: ep.source,
            url: ep.url
          }];
          return list.map(function (s) {
            return {
              title: s.title || tabName || '',
              url: s.source && s.source.url || s.url || ''
            };
          }).filter(function (s) {
            return s.url;
          });
        }

        function episodes(list, tabName) {
          return (list || []).map(function (ep) {
            return {
              title: ep.title || '',
              sounds: sounds(ep, tabName)
            };
          });
        }

        tabs.forEach(function (tab) {
          if (!tab || tab.disabled || /Трейлер/i.test(tab.tabName || '')) return;
          if (tab.seasons) tab.seasons.forEach(function (s) {
            tree.seasons.push({
              title: s.title || '',
              episodes: episodes(s.episodes, tab.tabName)
            });
          });else if (tab.episodes) tree.seasons.push({
            title: tab.tabName || '1',
            episodes: episodes(tab.episodes, tab.tabName)
          });else if (tab.url) tree.movies.push({
            title: tab.tabName || select_title,
            url: tab.url
          });
        });
        return tree;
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
            return s ? {
              title: ep.title,
              quality: '',
              info: s.title ? ' / ' + s.title : '',
              link: s.url
            } : null;
          }).filter(Boolean);
        }

        return extract.movies.map(function (mv) {
          return {
            title: mv.title,
            quality: '',
            info: '',
            link: mv.url
          };
        });
      }

      // tortuga.tw player page -> { file, subtitles }. The page's PlayerJS config has
      // file/subtitle strings in tortuga's own encoding: uaserials.decodeTortuga().
      function getStream(element, onSuccess, onError) {
        if (element.file) return onSuccess(element);
        if (/\.m3u8|\.mp4/.test(element.link)) {
          element.file = element.link;
          return onSuccess(element);
        }
        request(component.fixLink(element.link, ref), function (str) {
          var file = str.match(/\bfile\s*:\s*["']([^"']+)["']/);
          var subs = str.match(/\bsubtitle\s*:\s*["']([^"']+)["']/);
          element.file = file ? uaserials.decodeTortuga(file[1]) : '';
          element.subtitles = subs ? parseSubtitles(uaserials.decodeTortuga(subs[1])) : false;
          if (element.file) onSuccess(element);else onError();
        }, onError);
      }

      // PlayerJS subtitle format: "[Label]url,[Label2]url2"
      function parseSubtitles(str) {
        if (!str) return false;
        var list = str.split(',').map(function (part) {
          var m = part.match(/^\[([^\]]*)\](.+)$/);
          return m ? {
            label: m[1],
            url: m[2]
          } : {
            label: '',
            url: part
          };
        }).filter(function (s) {
          return /^https?:\/\//.test(s.url);
        });
        return list.length ? list : false;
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
            if (object.movie.id) Lampa.Favorite.add('history', object.movie, 100);
            component.loading(true);
            getStream(element, function () {
              component.loading(false);
              var first = {
                url: element.file,
                subtitles: element.subtitles,
                timeline: element.timeline,
                title: items.length > 1 ? element.title : select_title
              };
              var playlist = items.map(function (elem) {
                if (elem === element) return first;
                var cell = {
                  url: function url(call) {
                    getStream(elem, function () {
                      cell.url = elem.file;
                      cell.subtitles = elem.subtitles;
                      call();
                    }, function () {
                      cell.url = '';
                      call();
                    });
                  },
                  timeline: elem.timeline,
                  title: elem.title
                };
                return cell;
              });
              if (playlist.length > 1) first.playlist = playlist;
              Lampa.Player.play(first);
              Lampa.Player.playlist(playlist);

              if (viewed.indexOf(hash) == -1) {
                viewed.push(hash);
                item.append('<div class="torrent-item__viewed">' + Lampa.Template.get('icon_star', {}, true) + '</div>');
                Lampa.Storage.set('online_view', viewed);
              }
            }, function () {
              component.loading(false);
              Lampa.Noty.show(Lampa.Lang.translate('online_mod_nolink'));
            });
          });
          component.append(item);
          component.contextmenu({
            item: item,
            view: view,
            viewed: viewed,
            hash_file: hash,
            file: function file(call) {
              getStream(element, function () {
                call({
                  file: element.file,
                  quality: false,
                  subtitles: element.subtitles
                });
              }, function () {
                call({
                  file: ''
                });
              });
            }
          });
        });
        component.start(true);
      }
    }

    // Passphrase for the player blobs. Empty until extracted; can be overridden in settings
    // (online_mod_uaserials_key) if the site rotates it, without a new build.
    uaserials.DEFAULT_KEY = '';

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

    // tortuga.tw TortugaCore fields (file, poster, subtitle, ...): base64; byte 0 is a marker (0x52),
    // then each byte i is XORed with (0x5f + 7 * i) & 255; the result is UTF-8. Plain URLs pass through.
    uaserials.decodeTortuga = function (str) {
      if (!str) return '';
      if (/^https?:\/\//.test(str)) return str;
      var bin;

      try {
        bin = atob(str.replace(/=+$/, '') + '===='.slice(0, (4 - str.replace(/=+$/, '').length % 4) % 4));
      } catch (e) {
        return '';
      }

      var out = '';

      for (var i = 1; i < bin.length; i++) {
        out += String.fromCharCode(bin.charCodeAt(i) ^ 0x5f + 7 * (i - 1) & 255);
      }

      try {
        return decodeURIComponent(escape(out));
      } catch (e) {
        return out;
      }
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

