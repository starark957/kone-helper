const test = require('node:test');
const assert = require('node:assert/strict');
const { SITES, canSearch, searchUrl, isExpired, findFresh } = require('../src/lib/image-search.js');

// 코네 이미지 주소의 모양: 서명에 %2B, %3D가 들어 있다
const IMAGE = 'https://gimel.mittere.io/0123abcd?v=1700000000-ab%2Bcd%2Fef%3D';

test('고른 사이트에 이미지 주소를 서명까지 그대로 넘긴다', () => {
  // 2027-01-02에 쓰던 주소. 사이트가 바꾸면 여기도 함께 고친다
  const parts = Object.fromEntries(SITES.map((site) => {
    const url = new URL(searchUrl(site, IMAGE));
    assert.equal(url.hash, '');
    return [site.name, [url.origin + url.pathname, Object.fromEntries(url.searchParams)]];
  }));
  assert.deepEqual(parts, {
    'Google 렌즈': ['https://lens.google.com/uploadbyurl', { url: IMAGE }],
    Bing: ['https://www.bing.com/images/search', { view: 'detailv2', iss: 'sbi', form: 'SBIIDP', sbisrc: 'UrlPaste', q: `imgurl:${IMAGE}` }],
    Yandex: ['https://yandex.com/images/search', { rpt: 'imageview', url: IMAGE }],
    SauceNAO: ['https://saucenao.com/search.php', { url: IMAGE }],
    ascii2d: [`https://ascii2d.net/search/url/${encodeURIComponent(IMAGE)}`, {}],
  });
});

test('밖에서 열 수 없는 이미지는 검색하지 않는다', () => {
  assert.equal(canSearch(IMAGE), true);
  for (const src of [undefined, '', 'data:image/png;base64,AAAA', 'blob:https://kone.gg/1', 'http://example.com/a.png']) {
    assert.equal(canSearch(src), false);
  }
});

test('만든 지 9분이 지난 코네 이미지 주소만 새로 받는다', () => {
  const made = 1700000000_000;
  assert.equal(isExpired(IMAGE, made), false);
  assert.equal(isExpired(IMAGE, made + 9 * 60_000), false);
  assert.equal(isExpired(IMAGE, made + 9 * 60_000 + 1), true);
  // 만든 시각이 없거나(서브와 프로필의 아이콘) 다른 값이 더 붙은 주소
  for (const src of [`${IMAGE}&id=2`, 'https://api.kone.gg/v1/sub/1/icon?v=1700000000000000000', 'https://example.com/a.png', undefined]) {
    assert.equal(isExpired(src, made + 9e9), false);
  }
});

test('새로 받은 페이지에서 같은 이미지의 새 주소를 찾는다', () => {
  const fresh = IMAGE.replace('1700000000-ab', '1700009999-XY');
  const other = fresh.replace('0123abcd', '0123abcdef');
  assert.equal(findFresh(`<img src="${other}" alt=""><img src="${fresh}" alt="">`, IMAGE), fresh);
  assert.equal(findFresh(`{url:"${fresh}",width:1}`, IMAGE), fresh);
  assert.equal(findFresh(`<p>${IMAGE}</p><img src="${fresh}"><p>${IMAGE}</p>`, IMAGE), fresh); // 글에 적힌 예전 주소
  assert.equal(findFresh(`<img src="${other}">`, IMAGE), null);
  assert.equal(findFresh(fresh.replace('gimel.', 'gimelx'), IMAGE), null); // 주소의 점은 아무 글자나 뜻하지 않는다
  assert.equal(findFresh(`<p>${IMAGE.replace('1700000000', '1699999999')} ${IMAGE}</p>`, IMAGE), null); // 더 예전 주소로 바꾸지 않는다
  assert.equal(findFresh('', IMAGE), null);
});
