// 이미지 검색: 우클릭 메뉴의 항목과, 이미지 주소를 검색 사이트에 넘기는 주소를 만든다.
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

  const PARENT = 'image-search';
  /** 검색 사이트가 받아 갈 수 있는 이미지 주소. data:나 blob:은 이 브라우저에서만 열린다. */
  const IMAGES = 'https://*/*';

  /** 우클릭 메뉴의 항목(contextMenus.create의 인자). 위 항목이 아래 항목보다 앞에 온다. */
  function menuItems() {
    const where = { contexts: ['image'], documentUrlPatterns: ['https://kone.gg/*'], targetUrlPatterns: [IMAGES] };
    return [
      { id: PARENT, title: '이미지 검색', ...where },
      ...SITES.map((site) => ({ id: `${PARENT}:${site.id}`, parentId: PARENT, title: site.name, ...where })),
    ];
  }

  /** 메뉴에서 고른 사이트의 검색 주소. 이 메뉴가 아니거나 넘길 수 없는 이미지면 null이다. */
  function searchUrl(menuItemId, src) {
    const site = SITES.find(({ id }) => menuItemId === `${PARENT}:${id}`);
    if (!site || !/^https:\/\//i.test(src ?? '')) return null;
    return site.prefix + encodeURIComponent(src); // 코네 이미지 주소의 서명(?v=)까지 한 덩어리로 넘긴다
  }

  /** 검색 사이트가 이미지를 받아 갈 시간을 남기고 바꾼다. */
  const KEEP_MS = 9 * 60_000;

  /** 이미지 주소가 만료되었거나 곧 만료되는지. 코네의 이미지 주소와 모양이 다르면(다른 값이 더 붙은 것도) 만료되지 않는 것으로 본다. */
  function isExpired(src, now = Date.now()) {
    const made = /^[^?#]+\?v=(\d{10})-[^&#]+$/.exec(src ?? '')?.[1];
    return made !== undefined && now - Number(made) * 1000 > KEEP_MS;
  }

  /** 새로 받은 페이지(html)에서 같은 이미지의 새 주소를 찾는다. 글에 예전 주소가 적혀 있을 수 있어 가장 최근 것을 고른다. 없으면 null이다. */
  function findFresh(html, src) {
    const base = src.split('?')[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    let best = null;
    for (const [url, made] of html.matchAll(new RegExp(`${base}\\?v=(\\d{10})-[\\w%.~+/=-]+`, 'g'))) {
      if (!best || made > best.made) best = { url, made };
    }
    return best?.url ?? null;
  }

  const imageSearch = { SITES, menuItems, searchUrl, isExpired, findFresh };

  if (typeof module === 'object' && module.exports) module.exports = imageSearch;
  else root.B64D = Object.assign(root.B64D || {}, { imageSearch });
})(globalThis);
