// Catalogue parsers from src/catalog.js, on markup shaped like uaserials.com's (checked 2026-12-19).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const src = await readFile(new URL('../src/catalog.js', import.meta.url), 'utf8');
const pure = src.slice(src.indexOf('    uaserials.SECTIONS ='), src.indexOf('    // TMDB card -> uaserials page'));
const u = new Function('function uaserials() {}\n' + pure + '\nreturn uaserials;')();

const card = (id, title, orig, label = '') => `<div class="short-item k592eab width-16">
	<div class="short-cols fx-row">
		<a class="short-img img-fit" href="https://uaserials.com/${id}-slug.html" data-ml>
			<img class="lazyload" data-src="https://uaserials.com/posters/${id}.jpg" src="/media/default.png" width="250" height="375" alt="${title}">
            ${label ? `<div class="short-label short-label-level-1" align="left"><span>${label}</span></div>` : ''}
            <div class="short-mask"><span class="fa fa-play"></span></div>
		</a>
        <div class="th-title truncate" align="center">${title}</div>
        <div class="th-title-oname truncate" align="center">${orig}</div>
	</div>
</div>`;

test('parseCatalog reads cards and the last page', () => {
  const html = `<div id='dle-content'>${card(8307, 'Персі Джексон та Олімпійці', 'Percy Jackson and the Olympians', '1-3 сезон')}${card(1693, 'Сам удома', 'Home Alone')}${card(5, 'Том &amp; Джеррі', 'Tom &#039;n&#039; Jerry')}</div>
<div class="navigation fx-row fx-center"><span>1</span> <a href="https://uaserials.com/series/page/2/">2</a> <span class="nav_ext">...</span> <a href="https://uaserials.com/series/page/97/">97</a></div>`;
  const res = u.parseCatalog(html);
  assert.equal(res.total_pages, 97);
  assert.equal(res.cards.length, 3);
  assert.deepEqual(res.cards[0], {
    id: '8307', link: 'https://uaserials.com/8307-slug.html', title: 'Персі Джексон та Олімпійці',
    orig_title: 'Percy Jackson and the Olympians', poster: 'https://uaserials.com/posters/8307.jpg', label: '1-3 сезон',
  });
  assert.equal(res.cards[1].label, '');
  assert.equal(res.cards[2].title, 'Том & Джеррі');
  assert.equal(res.cards[2].orig_title, "Tom 'n' Jerry");
});

test('parseCatalog: no pager means one page, no cards means empty', () => {
  assert.equal(u.parseCatalog(card(1, 'A', 'B')).total_pages, 1);
  assert.deepEqual(u.parseCatalog('<html></html>'), { cards: [], total_pages: 1 });
});

test('parseTitlePage reads JSON-LD, IMDb id and rating', () => {
  const ld = { '@context': 'https://schema.org', '@graph': [{ '@type': 'BreadcrumbList' }, {
    '@type': 'TVSeries', name: 'Відьмак', alternateName: 'The Witcher', image: 'https://uaserials.com/posters/1362.jpg',
    datePublished: '2019', genre: ['Драма', 'Фентезі'], description: 'Геральт з Рівії.',
    countryOfOrigin: [{ '@type': 'Country', name: 'Польща' }, { '@type': 'Country', name: 'США' }] }] };
  const html = `<script type="application/ld+json">${JSON.stringify(ld)}</script>
<a target="_blank" href="https://imdb.com/title/tt5180504/" class="short-rate-in short-rate-imdb cursor-help" data-text="imdb"><span>7.8</span></a>`;
  assert.deepEqual(u.parseTitlePage(html), {
    imdb: 'tt5180504', type: 'tv', title: 'Відьмак', orig_title: 'The Witcher', year: '2019',
    genres: ['Драма', 'Фентезі'], countries: ['Польща', 'США'], overview: 'Геральт з Рівії.', poster: 'https://uaserials.com/posters/1362.jpg', rating: 7.8,
  });
});

test('parseTitlePage: film without IMDb link', () => {
  const html = `<script type="application/ld+json">{"@type":"Movie","name":"Фільм","datePublished":"2024"}</script>`;
  const res = u.parseTitlePage(html);
  assert.equal(res.type, 'movie');
  assert.equal(res.imdb, '');
  assert.equal(res.year, '2024');
  assert.equal(res.rating, 0);
});
