// 품번 링크 E2E: 실제 확장을 연 Chromium에서 품번(RJ·VJ·BJ)이 DLsite 링크가 되는지 확인한다.
// 외부 사이트에는 접속하지 않는다. 코네와 DLsite의 요청은 모두 가로채고, DNS도 풀리지 않게 한다.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { test, expect, chromium } = require('@playwright/test');

const ROOT = path.resolve(__dirname, '..', '..');
const POST_URL = 'https://kone.gg/s/e2e/product-post';
const LIST_URL = 'https://kone.gg/s/e2e';
const PAGE = (code) => `https://www.dlsite.com/home/work/=/product_id/${code}.html`;
const b64 = (text) => Buffer.from(text).toString('base64');

function fixture(name) {
  const html = fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', name), 'utf8');
  return html.replace(/<script src=[^>]*><\/script>/g, '').replace(/<link rel="stylesheet"[^>]*>/g, '');
}

/** 본문에 품번이 있는 문단들을 더한 게시물. 댓글 하나도 품번으로 바꾼다. */
function postHtml() {
  const lines = {
    plain: '추천작 RJ01235295 입니다',
    several: '[RJ071591]작품 VJ015443, bj02928040',
    none: 'RJ12345 https://example.com/RJ071591.html XRJ071591',
    mixed: `${b64('안녕하세요')} RJ071591 ${b64('반갑습니다')}`,
    decoded: b64('작품 번호는 RJ071591 입니다'),
  };
  const body = Object.entries(lines).map(([id, text]) => `<p id="r-${id}">${text}</p>`);
  body.push('<p id="r-inlink"><a href="#x">RJ071591 자세히</a></p>');
  // 작성자가 이미 링크를 건 품번
  body.push('<p id="r-own"><a href="https://www.dlsite.com/maniax/work/=/product_id/RJ071591.html" title="원래 설명">RJ071591</a></p>');
  body.push('<p id="r-other"><a href="https://example.com/file">RJ071591</a></p>');
  body.push('<p id="r-fake"><a href="https://notdlsite.com/www.dlsite.com/RJ071591">RJ071591</a></p>');
  body.push('<p id="r-many"><a href="https://example.com/list">RJ071591 VJ015443</a></p>');
  return fixture('kone-post.html')
    .replace(/<script\b[\s\S]*?<\/script>/g, '')
    .replace(/(<p id="p-url")/, `${body.join('\n')}\n$1`)
    .replace('좋은 글 감사합니다 7JWI64WV7ZWY7IS47JqU', '이 작품은 RJ071591 이에요');
}

/** @type {import('@playwright/test').BrowserContext} */
let ctx;
/** @type {import('@playwright/test').Page} */
let page;
let popupUrl;

const link = (scope) => page.locator(`${scope} a.b64d-product`);

test.beforeAll(async () => {
  ctx = await chromium.launchPersistentContext('', {
    headless: false,
    args: [`--disable-extensions-except=${ROOT}`, `--load-extension=${ROOT}`, '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1'],
  });
  const pages = { [POST_URL]: postHtml(), [LIST_URL]: fixture('kone-list.html') };
  await ctx.route((url) => /^(https?|wss?):$/.test(url.protocol), (route) => {
    const url = route.request().url();
    const body = pages[url] ?? (url.startsWith('https://www.dlsite.com/') ? '<title>작품</title>' : null);
    return body === null ? route.abort('blockedbyclient') : route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body });
  });
  const worker = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
  popupUrl = `chrome-extension://${new URL(worker.url()).hostname}/src/popup/popup.html`;
});

test.afterAll(async () => {
  await ctx?.close();
});

test.beforeEach(async () => {
  page = await ctx.newPage();
  await page.goto(POST_URL);
  await expect(page.locator('#p-ko .b64d')).toHaveCount(1); // 처리가 끝났다
});

test.afterEach(async () => {
  await page.close();
});

test('본문, 제목, 댓글의 품번이 글자 그대로 DLsite 링크가 된다', async () => {
  await expect(link('#r-plain')).toHaveText('RJ01235295');
  await expect(link('#r-plain')).toHaveAttribute('href', PAGE('RJ01235295'));
  await expect(link('#r-plain')).toHaveAttribute('target', '_blank');
  await expect(link('#r-plain')).toHaveAttribute('rel', 'noopener noreferrer');
  expect(await page.locator('#r-plain').evaluate((p) => p.textContent)).toBe('추천작 RJ01235295 입니다');

  await expect(link('#r-several')).toHaveText(['RJ071591', 'VJ015443', 'bj02928040']);
  await expect(link('#r-several').nth(2)).toHaveAttribute('href', PAGE('BJ02928040'));
  expect(await page.locator('#r-several').evaluate((p) => p.textContent)).toBe('[RJ071591]작품 VJ015443, bj02928040');

  await expect(link('#post-article header h1')).toHaveAttribute('href', PAGE('RJ071591'));
  await expect(link('#c-text')).toHaveAttribute('href', PAGE('RJ071591'));
});

test('품번이 아닌 것, 주소의 일부, 이미 링크인 글자는 그대로 둔다', async () => {
  await expect(link('#r-none')).toHaveCount(0);
  await expect(link('#r-inlink')).toHaveCount(0);
  await expect(page.locator('#r-inlink a')).toHaveCount(1);
});

test('Base64와 섞여 있어도, Base64를 푼 글 안에 있어도 링크가 된다', async () => {
  await expect(page.locator('#r-mixed .b64d')).toHaveText(['안녕하세요', '반갑습니다']);
  await expect(link('#r-mixed')).toHaveAttribute('href', PAGE('RJ071591'));
  expect(await page.locator('#r-mixed').evaluate((p) => p.textContent)).toBe('안녕하세요 RJ071591 반갑습니다');

  await expect(link('#r-decoded .b64d')).toHaveAttribute('href', PAGE('RJ071591'));
  await expect(page.locator('#r-decoded .b64d')).toHaveText('작품 번호는 RJ071591 입니다');
});

test('누르면 새 탭에서 열리고, 원문 말풍선이나 댓글 행의 클릭 처리로 퍼지지 않는다', async () => {
  for (const target of [link('#r-plain'), link('#r-decoded'), link('#c-text')]) {
    const href = await target.getAttribute('href');
    const [tab] = await Promise.all([ctx.waitForEvent('page'), target.click()]);
    await expect(tab).toHaveURL(href);
    await tab.close();
    await expect(page.locator('.b64d-pop')).toHaveCount(0);
  }
  await expect(page.locator('#row-text')).toHaveAttribute('data-row-clicks', '0');
  // 품번이 아닌 글자를 누르면 원문이 나온다
  await page.locator('#r-decoded .b64d').click({ position: { x: 8, y: 8 } });
  await expect(page.locator('.b64d-pop-raw')).toHaveText(b64('작품 번호는 RJ071591 입니다'));
});

test('프레임워크가 글자를 바꾸면 예전 링크가 남지 않고 새 품번으로 바뀐다', async () => {
  await expect(link('#r-plain')).toHaveCount(1);
  await page.locator('#r-plain').evaluate((p) => { p.firstChild.data = '다른 글 VJ015443'; });
  await expect(link('#r-plain')).toHaveText('VJ015443');
  expect(await page.locator('#r-plain').evaluate((p) => p.textContent)).toBe('다른 글 VJ015443');
});

test('글 목록의 품번은 링크로 만들지 않는다', async () => {
  await page.goto(LIST_URL);
  await expect(page.locator('.b64d').first()).toBeVisible();
  await expect(page.locator('a[href*="/s/"]', { hasText: 'RJ071591' }).first()).toBeAttached();
  await expect(page.locator('a.b64d-product')).toHaveCount(0);
});

test('작성자가 링크를 건 품번은 주소를 그대로 두고, DLsite로 가면 이름표를 붙인다', async () => {
  const own = page.locator('#r-own a');
  const label = (a) => a.evaluate((node) => getComputedStyle(node, '::before').content);
  await expect(own).toHaveAttribute('data-b64d-product', 'RJ071591');
  await expect(own).toHaveAttribute('href', 'https://www.dlsite.com/maniax/work/=/product_id/RJ071591.html');
  await expect(own).toHaveAttribute('title', '원래 설명');
  expect(await label(own)).toBe('"DLsite"');
  await expect(own).toHaveCSS('text-decoration-line', 'none');
  // 다른 곳으로 가는 링크에는 이름표를 붙이지 않는다
  for (const id of ['r-other', 'r-fake', 'r-inlink']) {
    const a = page.locator(`#${id} a`);
    await expect(a).toHaveAttribute('data-b64d-product', 'RJ071591');
    expect(await label(a)).toBe('none');
  }
  await expect(page.locator('#r-other a')).toHaveAttribute('href', 'https://example.com/file');
  await expect(page.locator('#r-many a')).not.toHaveAttribute('data-b64d-product'); // 어느 작품인지 정할 수 없다
  await expect(page.locator('#r-own a a, #r-other a a')).toHaveCount(0);

  // 페이지가 링크의 주소나 글자를 바꾸면 따라간다
  await own.evaluate((a) => { a.href = 'https://example.com/moved'; });
  await expect(own).not.toHaveAttribute('data-b64d-site');
  await expect(own).toHaveAttribute('data-b64d-product', 'RJ071591');
  await own.evaluate((a) => { a.firstChild.data = '받기'; });
  await expect(own).not.toHaveAttribute('data-b64d-product');

  const other = page.locator('#r-other a');
  const before = '<a href="https://example.com/file">RJ071591</a>';
  try {
    await ctx.serviceWorkers()[0].evaluate(() => chrome.storage.sync.set({ productLinks: false }));
    await expect(other).not.toHaveAttribute('data-b64d-product');
    expect(await page.locator('#r-other').innerHTML()).toBe(before);
  } finally {
    await ctx.serviceWorkers()[0].evaluate(() => chrome.storage.sync.clear());
  }
});

test('팝업에서 끄면 원래 글자로 돌아가고, 자동 디코딩을 꺼도 품번 링크는 그대로다', async () => {
  const popup = await ctx.newPage();
  await popup.goto(popupUrl);
  try {
    await popup.getByRole('tab', { name: '편의·화면' }).click();
    const toggle = popup.locator('input[data-key="productLinks"]');
    const row = popup.locator('#products label.row', { has: toggle });
    await expect(row.locator('.title')).toHaveText('품번 링크');
    await expect(row.locator('.desc')).toHaveText('RJ, VJ, BJ 번호를 누르면 작품 페이지를 엽니다');
    await expect(toggle).toBeChecked();

    await row.click();
    await expect(toggle).not.toBeChecked();
    await expect(page.locator('a.b64d-product')).toHaveCount(0);
    expect(await page.locator('#r-several').evaluate((p) => [p.childNodes.length, p.textContent])).toEqual([1, '[RJ071591]작품 VJ015443, bj02928040']);
    await expect(page.locator('#r-decoded .b64d')).toHaveText('작품 번호는 RJ071591 입니다');

    await row.click();
    await expect(link('#r-several')).toHaveCount(3);
    await popup.evaluate(() => chrome.storage.sync.set({ enabled: false }));
    await expect(page.locator('.b64d')).toHaveCount(0);
    await expect(link('#r-several')).toHaveCount(3);
    await expect(link('#post-article header h1')).toHaveCount(1);
    await expect(link('#r-decoded')).toHaveCount(0);

    // 제목 디코딩만 꺼도 제목의 품번은 링크다
    await popup.evaluate(() => chrome.storage.sync.set({ enabled: true, areaTitle: false }));
    await expect(page.locator('#r-decoded .b64d')).toHaveCount(1);
    await expect(page.locator('#post-article header h1 .b64d')).toHaveCount(0);
    await expect(link('#post-article header h1')).toHaveCount(1);
  } finally {
    await popup.evaluate(() => chrome.storage.sync.clear());
    await popup.close();
  }
});

test('자동 디코딩을 꺼도 품번 링크를 쓰면 팝업에서 강조 색상을 바꿀 수 있다', async () => {
  const popup = await ctx.newPage();
  await popup.goto(popupUrl);
  try {
    const green = popup.locator('input[name="color"][value="green"]');
    await popup.evaluate(() => chrome.storage.sync.set({ enabled: false }));
    await expect(popup.locator('input[data-key="areaTitle"]')).toBeDisabled();
    await popup.locator('.swatch', { has: green }).click();
    await expect(page.locator('html')).toHaveAttribute('data-b64d-color', 'green');
    // 색을 쓰는 것이 하나도 없으면 막는다
    await popup.evaluate(() => chrome.storage.sync.set({ productLinks: false }));
    await expect(green).toBeDisabled();
    await popup.evaluate(() => chrome.storage.sync.set({ enabled: true }));
    await expect(green).toBeEnabled();
  } finally {
    await popup.evaluate(() => chrome.storage.sync.clear());
    await popup.close();
  }
});

test('앞에 사이트 이름표가 붙지만 복사한 글에는 섞이지 않고, 색은 강조 색상을 따른다', async () => {
  const label = () => link('#r-plain').evaluate((a) => {
    const before = getComputedStyle(a, '::before');
    return { content: before.content, background: before.backgroundColor, border: getComputedStyle(a).borderTopColor };
  });
  const blue = await label();
  expect(blue.content).toBe('"DLsite"');
  await expect(link('#r-plain')).toHaveCSS('text-decoration-line', 'none');
  const copied = await page.locator('#r-plain').evaluate((p) => {
    getSelection().selectAllChildren(p);
    return getSelection().toString();
  });
  expect(copied).toBe('추천작 RJ01235295 입니다');

  const worker = ctx.serviceWorkers()[0];
  try {
    await worker.evaluate(() => chrome.storage.sync.set({ color: 'pink' }));
    await expect(page.locator('html')).toHaveAttribute('data-b64d-color', 'pink');
    const pink = await label();
    expect(pink.background).not.toBe(blue.background);
    expect(pink.border).not.toBe(blue.border);
  } finally {
    await worker.evaluate(() => chrome.storage.sync.clear());
  }
});

for (const theme of ['light', 'dark']) {
  test(`화면 확인용 사진 (${theme})`, async () => {
    await page.evaluate((dark) => document.documentElement.classList.toggle('dark', dark), theme === 'dark');
    await link('#r-several').first().scrollIntoViewIfNeeded();
    await page.screenshot({ path: test.info().outputPath(`products-${theme}.png`) });
  });
}
