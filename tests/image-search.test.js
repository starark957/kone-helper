const test = require('node:test');
const assert = require('node:assert/strict');
const { SITES, menuItems, searchUrl, isExpired, findFresh } = require('../src/lib/image-search.js');

// 코네 이미지 주소의 모양: 서명에 %2B, %3D가 들어 있다
const IMAGE = 'https://gimel.mittere.io/0123abcd?v=1700000000-ab%2Bcd%2Fef%3D';

test('메뉴는 코네의 이미지에만 나오고, 사이트마다 항목이 하나씩 있다', () => {
  const [parent, ...items] = menuItems();
  assert.equal(parent.title, '이미지 검색');
  assert.deepEqual(items.map((item) => item.title), ['Google 렌즈', 'Bing', 'Yandex', 'SauceNAO', 'ascii2d']);
  assert.equal(new Set([parent, ...items].map((item) => item.id)).size, SITES.length + 1);
  for (const item of items) assert.equal(item.parentId, parent.id);
  for (const item of [parent, ...items]) {
    assert.deepEqual(item.contexts, ['image']);
    assert.deepEqual(item.documentUrlPatterns, ['https://kone.gg/*']);
    assert.deepEqual(item.targetUrlPatterns, ['https://*/*']);
  }
});

test('고른 사이트에 이미지 주소를 서명까지 그대로 넘긴다', () => {
  // 2027-01-02에 쓰던 주소. 사이트가 바꾸면 여기도 함께 고친다
  const parts = Object.fromEntries(menuItems().slice(1).map((item) => {
    const url = new URL(searchUrl(item.id, IMAGE));
    assert.equal(url.hash, '');
    return [item.title, [url.origin + url.pathname, Object.fromEntries(url.searchParams)]];
  }));
  assert.deepEqual(parts, {
    'Google 렌즈': ['https://lens.google.com/uploadbyurl', { url: IMAGE }],
    Bing: ['https://www.bing.com/images/search', { view: 'detailv2', iss: 'sbi', form: 'SBIIDP', sbisrc: 'UrlPaste', q: `imgurl:${IMAGE}` }],
    Yandex: ['https://yandex.com/images/search', { rpt: 'imageview', url: IMAGE }],
    SauceNAO: ['https://saucenao.com/search.php', { url: IMAGE }],
    ascii2d: [`https://ascii2d.net/search/url/${encodeURIComponent(IMAGE)}`, {}],
  });
});

test('이 메뉴가 아니거나 밖에서 열 수 없는 이미지면 아무 데도 보내지 않는다', () => {
  const [parent, first] = menuItems();
  assert.equal(searchUrl(parent.id, IMAGE), null);
  assert.equal(searchUrl('image-search:없는곳', IMAGE), null);
  for (const src of [undefined, '', 'data:image/png;base64,AAAA', 'blob:https://kone.gg/1', 'http://example.com/a.png']) {
    assert.equal(searchUrl(first.id, src), null);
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
  assert.equal(findFresh('', IMAGE), null);
});
