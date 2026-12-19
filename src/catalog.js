    // ===== UASerials catalogue (lampa-uaserials) =====
    // Adds "UASerials" to Lampa's menu: rows per site section (series, films, ...), "more" opens a
    // paged list. Opening a card reads the title page, finds its IMDb id and replaces the screen
    // with Lampa's normal TMDB card (so favourites, history and every online_mod source work); the
    // UASerials source then plays that exact page instead of searching. Titles TMDB doesn't know
    // open as a card built from the page itself. Must stay ES5.

    uaserials.SECTIONS = [{
      url: 'series',
      title: 'Серіали',
      tv: true
    }, {
      url: 'films',
      title: 'Фільми',
      tv: false
    }, {
      url: 'cartoons',
      title: 'Мультсеріали',
      tv: true
    }, {
      url: 'fcartoon',
      title: 'Мультфільми',
      tv: false
    }, {
      url: 'anime',
      title: 'Аніме'
    }];

    uaserials.decodeEntities = function (str) {
      return (str || '').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&laquo;/g, '«').replace(/&raquo;/g, '»').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/^\s+|\s+$/g, '');
    };

    // Section page (/series/, /films/page/2/, ...): 18 <div class="short-item"> cards + a pager.
    uaserials.parseCatalog = function (html) {
      var dec = uaserials.decodeEntities;
      var pick = function pick(chunk, re) {
        var m = chunk.match(re);
        return m ? dec(m[1]) : '';
      };
      var cards = [];
      html.split('<div class="short-item').slice(1).forEach(function (chunk) {
        var link = pick(chunk, /class="short-img[^"]*"\s+href="([^"]+)"/);
        var id = (link.match(/\/(\d+)-[^\/]*\.html/) || [])[1];
        if (!id) return;
        cards.push({
          id: id,
          link: link,
          title: pick(chunk, /class="th-title truncate"[^>]*>([^<]*)</),
          orig_title: pick(chunk, /class="th-title-oname truncate"[^>]*>([^<]*)</),
          poster: pick(chunk, /data-src="([^"]+)"/),
          label: pick(chunk, /class="short-label[^"]*"[^>]*>\s*<span>([^<]*)</)
        });
      });
      var nav = (html.match(/<div class="navigation[^"]*">([\s\S]*?)<\/div>/) || [])[1] || '';
      var total = 1;
      (nav.match(/>\s*(\d+)\s*</g) || []).forEach(function (m) {
        total = Math.max(total, parseInt(m.replace(/\D/g, '')) || 1);
      });
      return {
        cards: cards,
        total_pages: total
      };
    };

    // Title page: JSON-LD (TVSeries/Movie) for the details, an imdb.com link for the id.
    uaserials.parseTitlePage = function (html) {
      var res = {
        imdb: (html.match(/imdb\.com\/title\/(tt\d+)/) || [])[1] || '',
        type: '',
        title: '',
        orig_title: '',
        year: '',
        genres: [],
        countries: [],
        overview: '',
        poster: '',
        rating: parseFloat((html.match(/short-rate-imdb[^>]*>\s*<span>([\d.]+)/) || [])[1]) || 0
      };
      var blocks = html.match(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g) || [];
      blocks.forEach(function (block) {
        var data;
        try {
          data = JSON.parse(block.replace(/^<script[^>]*>/, '').replace(/<\/script>$/, ''));
        } catch (e) {
          return;
        }
        (data['@graph'] || [data]).forEach(function (item) {
          if (res.type || !item || item['@type'] !== 'TVSeries' && item['@type'] !== 'Movie') return;
          res.type = item['@type'] === 'TVSeries' ? 'tv' : 'movie';
          res.title = item.name || '';
          res.orig_title = item.alternateName || '';
          res.year = (item.datePublished || '') + '';
          res.genres = item.genre || [];
          res.countries = (item.countryOfOrigin || []).map(function (c) {
            return c && c.name || c + '';
          });
          res.overview = item.description || '';
          res.poster = item.image || '';
        });
      });
      return res;
    };

    // TMDB card -> uaserials page, so the UASerials source plays the exact title it came from.
    uaserials.directMap = function () {
      var map = Lampa.Storage.get('online_mod_uaserials_direct', '{}');
      return map && typeof map === 'object' ? map : {};
    };

    uaserials.remember = function (method, id, link) {
      var map = uaserials.directMap();
      var keys = Object.keys(map);
      if (keys.length > 300) delete map[keys[0]];
      map[method + '_' + id] = link;
      Lampa.Storage.set('online_mod_uaserials_direct', map);
    };

    uaserials.directLink = function (movie) {
      if (!movie) return '';
      if (movie.uaserials_url) return movie.uaserials_url;
      var map = uaserials.directMap();
      return map[(movie.name || movie.original_name ? 'tv' : 'movie') + '_' + movie.id] || '';
    };

    uaserials.catalogSource = function () {
      var host = 'https://uaserials.com';
      var network = new Lampa.Reguest();
      var headers = Lampa.Platform.is('android') ? {
        'Origin': host,
        'Referer': host + '/',
        'User-Agent': Utils.baseUserAgent()
      } : {};

      function get(url, onSuccess, onError) {
        network.timeout(15000);
        network["native"](Utils.proxyLink(url, uaserials.proxyUrl()), function (str) {
          onSuccess((str || '') + '');
        }, onError, false, {
          dataType: 'text',
          headers: headers
        });
      }

      function sectionOf(url) {
        // Lampa's own links (genre tags on a fallback card) say 'movie' / 'tv'.
        if (url === 'movie') url = 'films';
        if (url === 'tv') url = 'series';
        return uaserials.SECTIONS.filter(function (s) {
          return s.url === url;
        })[0] || {
          url: url,
          title: 'UASerials'
        };
      }

      function toCard(c, section) {
        var tv = section.tv === true || section.tv !== false && /сезон|сері/i.test(c.label);
        var card = {
          id: 'uas' + c.id,
          source: 'uaserials',
          uaserials_url: c.link,
          poster: c.poster,
          img: c.poster,
          overview: '',
          vote_average: 0
        };
        if (tv) {
          card.name = c.title || c.orig_title;
          card.original_name = c.orig_title || c.title;
        } else {
          card.title = c.title || c.orig_title;
          card.original_title = c.orig_title || c.title;
        }
        return card;
      }

      function page(section_url, num, onSuccess, onError) {
        var section = sectionOf(section_url);
        get(host + '/' + section.url + '/' + (num > 1 ? 'page/' + num + '/' : ''), function (html) {
          var res = uaserials.parseCatalog(html);
          if (!res.cards.length) return onError();
          onSuccess({
            title: section.title,
            url: section.url,
            source: 'uaserials',
            page: num,
            total_pages: res.total_pages,
            results: res.cards.map(function (c) {
              return toCard(c, section);
            })
          });
        }, onError);
      }

      // "UASerials" screen: one row per section.
      function category(params, oncomplete, onerror) {
        var parts = uaserials.SECTIONS.map(function (section) {
          return function (call) {
            page(section.url, 1, call, function () {
              call();
            });
          };
        });

        function load(partLoaded, partEmpty) {
          Lampa.Api.partNext(parts, parts.length, partLoaded, partEmpty);
        }

        load(oncomplete, onerror);
        return load;
      }

      // "More" on a row: the section's paged list.
      function list(params, oncomplete, onerror) {
        page(params.url, params.page || 1, oncomplete, onerror);
      }

      function fallbackCard(card, info) {
        var tv = info.type ? info.type === 'tv' : !!card.original_name;
        var movie = {
          id: card.id,
          source: 'uaserials',
          uaserials_url: card.uaserials_url,
          overview: info.overview,
          poster: info.poster || card.poster,
          img: info.poster || card.poster,
          background_image: info.poster || card.poster,
          vote_average: info.rating,
          // Lampa's card header calls .join() on this, so it must be an array.
          production_countries: info.countries.map(function (name) {
            return {
              iso_3166_1: '',
              name: name
            };
          }),
          production_companies: [],
          genres: info.genres.map(function (g, i) {
            return {
              id: i,
              name: g,
              url: tv ? 'series' : 'films'
            };
          })
        };
        var date = info.year ? info.year + '-01-01' : '';
        // Lampa's card screen reads title/original_title for series too (TMDB data gets them copied).
        movie.title = info.title || card.title || card.name || '';
        movie.original_title = info.orig_title || card.original_title || card.original_name || movie.title;
        if (tv) {
          movie.name = movie.title;
          movie.original_name = movie.original_title;
          movie.first_air_date = date;
        } else movie.release_date = date;
        return movie;
      }

      // Opening a card: switch to the TMDB card when the page names an IMDb id TMDB knows.
      function full(params, oncomplete, onerror) {
        var card = params.card || {};
        if (!card.uaserials_url) return onerror();
        get(card.uaserials_url, function (html) {
          var info = uaserials.parseTitlePage(html);
          var own = function own() {
            oncomplete({
              movie: fallbackCard(card, info)
            });
          };
          if (!info.imdb || Lampa.Storage.field('online_mod_uaserials_catalog_tmdb') === false) return own();
          Lampa.Api.sources.tmdb.get('find/' + info.imdb + '?external_source=imdb_id', {}, function (data) {
            var tv = info.type ? info.type === 'tv' : !!card.original_name;
            var movies = data && data.movie_results || [];
            var shows = data && data.tv_results || [];
            var found = tv ? shows[0] || movies[0] : movies[0] || shows[0];
            if (!found || !found.id) return own();
            var method = found.name || found.original_name ? 'tv' : 'movie';
            found.source = 'tmdb';
            uaserials.remember(method, found.id, card.uaserials_url);
            Lampa.Activity.replace({
              url: '',
              component: 'full',
              id: found.id,
              method: method,
              card: found,
              source: 'tmdb'
            });
          }, own);
        }, onerror);
      }

      return {
        category: category,
        list: list,
        full: full,
        main: category,
        clear: function clear() {
          network.clear();
        }
      };
    };

    uaserials.initCatalog = function () {
      if (!Lampa.Api || !Lampa.Api.sources || Lampa.Api.sources.uaserials) return;
      Lampa.Api.sources.uaserials = uaserials.catalogSource();

      var addMenu = function addMenu() {
        if (Lampa.Storage.field('online_mod_uaserials_catalog') === false) return;
        if ($('.menu [data-action="uaserials"]').length) return;
        var item = $('<li class="menu__item selector" data-action="uaserials"><div class="menu__ico">' + '<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><rect x="2.5" y="4.5" width="19" height="13" rx="2" stroke="currentColor" stroke-width="2"/><path d="M8 21h8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M10 8.5v5l4.5-2.5L10 8.5z" fill="currentColor"/></svg>' + '</div><div class="menu__text">UASerials</div></li>');
        item.on('hover:enter', function () {
          Lampa.Activity.push({
            url: '',
            title: 'UASerials',
            component: 'category',
            source: 'uaserials',
            page: 1
          });
        });
        $('.menu .menu__list').eq(0).append(item);
      };

      if (window.appready) addMenu();else Lampa.Listener.follow('app', function (e) {
        if (e.type == 'ready') addMenu();
      });
    };
    // ===== end UASerials catalogue =====

