    // Kodik quality fix. ES5 only.
    // Kodik's link API lists at most 720, and for many films its "720" is really the 480 file
    // (`…/480.mp4:hls:manifest.m3u8`). The CDN path isn't signed per file, so the real 720/1080
    // files can be reached by swapping the name; 2160 never exists. The build patches upstream's
    // kodik getLinks callback to call kodikQuality.upgrade(json, decode, onLinks) once.
    var kodikQuality = {};

    kodikQuality.CANDIDATES = [1080, 720];

    // Quality of the file a link actually points at, or 0.
    kodikQuality.fileQuality = function (url) {
      var m = String(url || '').match(/\/(\d{3,4})\.mp4/);
      return m ? parseInt(m[1], 10) : 0;
    };

    kodikQuality.withQuality = function (url, q) {
      return String(url).replace(/\/\d{3,4}\.mp4/, '/' + q + '.mp4');
    };

    // links: Kodik's {"360":[{src}],…}; decode: upstream's link decoder.
    // Returns {links, top, url}: keys relabelled to the real file, plus the best URL to probe from.
    kodikQuality.normalize = function (links, decode) {
      var out = {};
      var top = 0;
      var url = '';
      Object.keys(links || {}).forEach(function (key) {
        var src = links[key] && links[key][0] && links[key][0].src;
        var link = src ? decode(src) : '';
        if (!link) return;
        var q = kodikQuality.fileQuality(link) || parseInt(key, 10) || 0;
        if (!q) return;
        out[q + ''] = [{ src: link }];
        if (q > top) {
          top = q;
          url = link;
        }
      });
      return { links: out, top: top, url: url };
    };

    kodikQuality.isPlaylist = function (text) {
      return typeof text === 'string' && text.indexOf('#EXTM3U') !== -1 && text.indexOf('#EXTINF') !== -1;
    };

    // probe(url, ok, fail) fetches the playlist text the player would fetch (the build passes one that
    // goes through upstream's stream proxy setting).
    kodikQuality.upgrade = function (json, decode, done, probe) {
      json.uas_checked = true;
      var norm;
      try {
        norm = kodikQuality.normalize(json.links, decode);
      } catch (e) {
        return done(json);
      }
      if (!norm.url) return done(json);
      var wanted = kodikQuality.CANDIDATES.filter(function (q) {
        return q > norm.top;
      });
      // Only URLs with the quality in the file name can be swapped.
      if (!wanted.length || !kodikQuality.fileQuality(norm.url)) {
        json.links = norm.links;
        return done(json);
      }
      probe = probe || kodikQuality.probe;
      var left = wanted.length;
      var finished = false;
      var finish = function () {
        if (finished) return;
        finished = true;
        json.links = norm.links;
        done(json);
      };
      var timer = setTimeout(finish, 8000);
      wanted.forEach(function (q) {
        var url = kodikQuality.withQuality(norm.url, q);
        var after = function () {
          left--;
          if (!left) {
            clearTimeout(timer);
            finish();
          }
        };
        probe(url, function (text) {
          if (!finished && kodikQuality.isPlaylist(text)) norm.links[q + ''] = [{ src: url }];
          after();
        }, after);
      });
    };

    kodikQuality.probe = function (url, ok, fail) {
      var net = new Lampa.Reguest();
      net.timeout(7000);
      net["native"](/^\/\//.test(url) ? 'https:' + url : url, ok, fail, false, { dataType: 'text' });
    };

