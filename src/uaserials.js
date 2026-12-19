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
      var extract = null;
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

      // The title page holds <player-control data-tag1='{"ciphertext":..,"iv":..,"salt":..}'>,
      // an AES (CryptoJS) blob decrypted by the site's player. Decoding it, and then the
      // tortuga.tw PlayerJS "file" field, is the next milestone (see README "Status").
      function parsePage(str) {
        var tags = [];
        var re = /data-tag\d+='(\{[^']*\})'/g;
        var m;

        while ((m = re.exec(str)) !== null) {
          try {
            tags.push(JSON.parse(m[1]));
          } catch (e) {}
        }

        extract = decodePlayer(tags);

        if (extract && extract.length) {
          component.loading(false);
          filter();
          append(filtred());
        } else {
          component.empty('UASerials: ' + (tags.length ? 'знайдено «' + page_title + '», але відтворення ще в розробці' : 'плеєр не знайдено'));
        }
      }

      // TODO(milestone 1): decrypt player-control tags -> [{ title, season, voice, file, subtitles }]
      function decodePlayer(tags) {
        return null;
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
          season: [],
          voice: []
        };
        component.filter(filter_items, choice);
      }

      function filtred() {
        return (extract || []).map(function (data) {
          return {
            title: data.title || select_title,
            quality: data.quality || '',
            info: data.voice ? ' / ' + data.voice : '',
            file: data.file,
            subtitles: data.subtitles || false
          };
        });
      }

      function getFile(element) {
        return {
          file: element.file,
          quality: false,
          subtitles: element.subtitles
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
            if (object.movie.id) Lampa.Favorite.add('history', object.movie, 100);
            var extra = getFile(element);
            if (!extra.file) return Lampa.Noty.show(Lampa.Lang.translate('online_mod_nolink'));
            var playlist = items.map(function (elem) {
              var ex = getFile(elem);
              return {
                url: ex.file,
                subtitles: ex.subtitles,
                timeline: elem.timeline,
                title: elem.title
              };
            });
            var first = playlist[items.indexOf(element)];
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
              call(getFile(element));
            }
          });
        });
        component.start(true);
      }
    }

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
    };

    uaserials.hideSettings = function (body) {
      $('[data-component="online_mod_uaserials"]', body).hide();
    };
    // ===== end UASerials source =====

