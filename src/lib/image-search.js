// 이미지 검색: 검색 사이트의 목록과, 이미지 주소를 사이트에 넘기는 주소.
// 코네의 이미지 주소는 ?v=<만든 시각>-<서명>이 붙어 있고, 만든 지 10분이 지나면 열리지 않는다.
(function (root) {
  'use strict';

  /** 메뉴에 나오는 순서 */
  const SITES = Object.freeze([
    { id: 'google', name: 'Google 렌즈', prefix: 'https://lens.google.com/uploadbyurl?url=' },
    { id: 'bing', name: 'Bing', prefix: 'https://www.bing.com/images/search?view=detailv2&iss=sbi&form=SBIIDP&sbisrc=UrlPaste&q=imgurl:' },
    { id: 'yandex', name: 'Yandex', prefix: 'https://yandex.com/images/search?rpt=imageview&url=' },
    { id: 'saucenao', name: 'SauceNAO', prefix: 'https://saucenao.com/search.php?url=' },
    { id: 'ascii2d', name: 'ascii2d', prefix: 'https://ascii2d.net/search/url/' },
  ]);

  /** 검색 사이트가 받아 갈 수 있는 이미지인지. data:나 blob:은 이 브라우저에서만 열린다. */
  function canSearch(src) {
    return /^https:\/\//i.test(src ?? '');
  }

  /** site에서 이미지를 찾는 주소. 코네 이미지 주소의 서명(?v=)까지 한 덩어리로 넘긴다. */
  function searchUrl(site, src) {
    return site.prefix + encodeURIComponent(src);
  }

  /** 검색 사이트가 이미지를 받아 갈 시간을 남기고 바꾼다. */
  const KEEP_MS = 9 * 60_000;

  /** 코네의 이미지 주소를 만든 시각(초). 주소의 모양이 다르면(다른 값이 더 붙은 것도) null이다. */
  function madeAt(src) {
    const made = /^[^?#]+\?v=(\d{10})-[^&#]+$/.exec(src ?? '')?.[1];
    return made ? Number(made) : null;
  }

  /** 이미지 주소가 만료되었거나 곧 만료되는지. 만든 시각을 모르는 주소는 만료되지 않는 것으로 본다. */
  function isExpired(src, now = Date.now()) {
    const made = madeAt(src);
    return made !== null && now - made * 1000 > KEEP_MS;
  }

  /** 새로 받은 페이지(html)에서 같은 이미지의 새 주소를 찾는다. 글에 예전 주소가 적혀 있을 수 있어 src보다 나중에 만든 것 중 가장 최근 것을 고른다. 없으면 null이다. */
  function findFresh(html, src) {
    const base = src.split('?')[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    let best = null;
    let latest = madeAt(src) ?? 0;
    for (const [url, made] of html.matchAll(new RegExp(`${base}\\?v=(\\d{10})-[\\w%.~+/=-]+`, 'g'))) {
      if (Number(made) <= latest) continue;
      latest = Number(made);
      best = url;
    }
    return best;
  }

  const imageSearch = { SITES, canSearch, searchUrl, isExpired, findFresh };

  if (typeof module === 'object' && module.exports) module.exports = imageSearch;
  else root.B64D = Object.assign(root.B64D || {}, { imageSearch });
})(globalThis);
