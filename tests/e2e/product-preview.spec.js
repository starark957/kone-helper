// 품번 미리보기 E2E: 품번 링크에 커서를 올리면 대표 이미지가 뜨는지 확인한다.
// 외부 사이트에는 접속하지 않는다. 이미지 요청은 가로채서 저장소의 아이콘으로 답하고, 보낸 내용을 기록한다.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { test, expect, chromium } = require('@playwright/test');

const ROOT = path.resolve(__dirname, '..', '..');
const POST_URL = 'https://kone.gg/s/e2e/preview-post';
const IMAGE = 'https://img.dlsite.jp/modpub/images2/work/doujin/RJ072000/RJ071591_img_main.jpg';
const PNG = fs.readFileSync(path.join(ROOT, 'icons', 'icon-128.png'));

const POST_HTML = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><style>
  body { margin: 0; padding: 16px; font: 15px/1.6 system-ui, sans-serif; }
  html.dark body { background: #0b0b0c; color: #e4e4e7; }
</style></head><body>
<div id="post-article"><header><h1>작품 소개</h1></header><div class="article-prose">
  <p id="v-one">추천작 RJ071591 입니다</p>
  <p id="v-two">다른 작품 VJ015443</p>
  <p id="v-missing">없는 작품 RJ999999</p>
  <p id="v-slow">느린 작품 RJ01000001</p>
  <p id="v-chip">${Buffer.from('작품 번호는 RJ071591 입니다').toString('base64')}</p>
  <p id="v-right" style="text-align: right">RJ071591</p>
  <p id="v-plain">다른 글</p>
  <p id="v-low" style="position: fixed; bottom: 4px; left: 16px; margin: 0">RJ071591</p>
  <div id="v-scroller" style="height: 40px; overflow: auto"><div style="height: 400px"></div></div>
  <div style="height: 3000px"></div>
</div></div>
<div id="svelte-announcer"></div></body></html>`;

/** @type {import('@playwright/test').BrowserContext} */
let ctx;
/** @type {import('@playwright/test').Page} */
let page;
let popupUrl;
/** 이미지 서버가 받은 요청 */
let requests = [];
/** 느린 이미지를 내보내는 함수 */
let releaseSlow = () => {};

const link = (id) => page.locator(`#${id} a.b64d-product`);
const box = () => page.locator('.b64d-preview');
const image = () => page.locator('.b64d-preview img');
const away = () => page.locator('#v-plain').hover();
const set = (values) => ctx.serviceWorkers()[0].evaluate((v) => chrome.storage.sync.set(v), values);

test.beforeAll(async () => {
  ctx = await chromium.launchPersistentContext('', {
    headless: false,
    args: [`--disable-extensions-except=${ROOT}`, `--load-extension=${ROOT}`, '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1'],
  });
  await ctx.route((url) => /^(https?|wss?):$/.test(url.protocol), async (route) => {
    const request = route.request();
    const url = request.url();
    if (url === POST_URL) return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: POST_HTML });
    if (!url.startsWith('https://img.dlsite.jp/')) return route.abort('blockedbyclient');
    requests.push({ url, headers: await request.allHeaders() });
    const headers = { 'access-control-allow-origin': '*' };
    if (/999999|RJ01000001/.test(url)) {
      if (/999999/.test(url)) return route.fulfill({ status: 404, headers, contentType: 'application/xml', body: '<Error/>' });
      await new Promise((resolve) => { releaseSlow = resolve; });
    }
    return route.fulfill({ status: 200, headers, contentType: 'image/png', body: PNG }).catch(() => {});
  });
  const worker = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
  popupUrl = `chrome-extension://${new URL(worker.url()).hostname}/src/popup/popup.html`;
});

test.afterAll(async () => {
  await ctx?.close();
});

test.beforeEach(async () => {
  requests = [];
  page = await ctx.newPage();
  await page.goto(POST_URL);
  await expect(link('v-one')).toHaveCount(1);
});

test.afterEach(async () => {
  releaseSlow();
  await page.close();
});

test('커서를 올리면 대표 이미지가 뜨고 벗어나면 사라지며, 올리기 전에는 아무것도 받지 않는다', async () => {
  await page.waitForTimeout(400);
  expect(requests).toEqual([]);
  await expect(box()).toHaveCount(0);

  await link('v-one').hover();
  await expect(box()).toBeVisible();
  await expect(image()).toHaveAttribute('src', IMAGE);
  await expect(image()).toHaveAttribute('alt', 'RJ071591 대표 이미지');
  await expect(image()).toHaveCSS('filter', 'none');
  // 상자가 커서를 가로채지 않는다
  await expect(box()).toHaveCSS('pointer-events', 'none');
  const [a, b] = [await link('v-one').boundingBox(), await box().boundingBox()];
  expect(b.y).toBeGreaterThanOrEqual(a.y + a.height); // 링크를 가리지 않는다

  await away();
  await expect(box()).toHaveCount(0);
  // 쿠키와 보고 있던 글의 주소는 보내지 않는다
  expect(requests.map((r) => r.url)).toEqual([IMAGE]);
  expect(requests[0].headers.referer).toBeUndefined();
  expect(requests[0].headers.cookie).toBeUndefined();
});

test('스치기만 하면 받지 않고, 다른 품번으로 옮기면 그 이미지로 바뀐다', async () => {
  await link('v-one').hover();
  await away();
  await page.waitForTimeout(400);
  expect(requests).toEqual([]);

  await link('v-one').hover();
  await expect(box()).toBeVisible();
  await link('v-two').hover();
  await expect(image()).toHaveAttribute('src', /VJ016000\/VJ015443_img_main\.jpg$/);
  await expect(box()).toHaveCount(1);
});

test('이미지가 없으면 상자를 띄우지 않고, 늦게 온 이미지는 커서가 떠났으면 띄우지 않는다', async () => {
  const response = page.waitForResponse(/RJ999999/);
  await link('v-missing').hover();
  await response;
  await page.waitForTimeout(200);
  await expect(box()).toHaveCount(0);

  await link('v-slow').hover();
  await expect.poll(() => requests.some((r) => /RJ01000001/.test(r.url))).toBe(true);
  await expect(box()).toHaveCount(0); // 받는 동안 빈 상자를 보이지 않는다
  await away();
  releaseSlow();
  await page.waitForTimeout(300);
  await expect(box()).toHaveCount(0);
});

test('풀린 글 안의 품번에서도 뜨고, 화면 끝에서도 잘리지 않는다', async () => {
  const { width, height } = await page.evaluate(() => ({ width: document.documentElement.clientWidth, height: innerHeight }));
  for (const id of ['v-chip', 'v-right', 'v-low']) {
    await link(id).hover();
    await expect(box()).toBeVisible();
    const b = await box().boundingBox();
    expect(b.x, id).toBeGreaterThanOrEqual(0);
    expect(b.y, id).toBeGreaterThanOrEqual(0);
    expect(b.x + b.width, id).toBeLessThanOrEqual(width);
    expect(b.y + b.height, id).toBeLessThanOrEqual(height);
    await away();
    await expect(box()).toHaveCount(0);
  }
  // 브라우저의 설명 글이 이미지와 겹치지 않는다(칩의 설명도 이어받지 않는다)
  expect(await link('v-one').evaluate((a) => a.title)).toBe('');
  expect(await link('v-chip').evaluate((a) => a.getAttribute('title'))).toBe('');
});

test('키보드로 옮겨 와도 뜨고, Esc, 스크롤, 누르기, 링크가 사라지는 것으로 닫힌다', async () => {
  await page.keyboard.press('Tab');
  await expect(link('v-one')).toBeFocused();
  await expect(box()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(box()).toHaveCount(0);

  await link('v-two').hover();
  await expect(box()).toBeVisible();
  // 링크와 상관없는 곳이 스크롤되는 것으로는 닫히지 않는다
  await page.locator('#v-scroller').evaluate((el) => new Promise((resolve) => {
    el.addEventListener('scroll', () => setTimeout(resolve, 50), { once: true });
    el.scrollTop = 100;
  }));
  await expect(box()).toBeVisible();
  await page.mouse.wheel(0, 300);
  await expect(box()).toHaveCount(0);
  await page.evaluate(() => scrollTo(0, 0));

  await away();
  await link('v-two').hover();
  await expect(box()).toBeVisible();
  const [tab] = await Promise.all([ctx.waitForEvent('page'), link('v-two').click()]);
  await tab.close();
  await expect(box()).toHaveCount(0);

  await page.bringToFront();
  await away();
  await link('v-one').hover();
  await expect(box()).toBeVisible();
  await page.locator('.article-prose').evaluate((el) => el.replaceChildren());
  await expect(box()).toHaveCount(0);
});

test('팝업: 흐리게를 켜면 흐리게 뜨고, 미리보기를 끄면 받지 않으며, 품번 링크를 끄면 둘 다 막힌다', async () => {
  const popup = await ctx.newPage();
  try {
    await popup.goto(popupUrl);
    await popup.getByRole('tab', { name: 'DLsite' }).click();
    await expect(popup.locator('#products .title')).toHaveText(['품번 링크', '미리보기 이미지', '미리보기 흐리게']);
    const row = (title) => popup.locator('#products label.row', { hasText: title });
    const input = (title) => row(title).locator('input');
    await expect(row('미리보기 이미지').locator('.desc')).toHaveText('커서를 올리면 DLsite에서 대표 이미지를 받아 옵니다');
    await expect(input('미리보기 이미지')).toBeChecked();
    await expect(input('미리보기 흐리게')).not.toBeChecked();
    await popup.screenshot({ path: test.info().outputPath('popup.png') });

    await row('미리보기 흐리게').click();
    await expect(input('미리보기 흐리게')).toBeChecked();
    await page.bringToFront();
    await link('v-one').hover();
    await expect(box()).toBeVisible();
    await expect(image()).toHaveCSS('filter', /^blur\(\d+px\)$/);
    await expect(box()).toHaveCSS('overflow', 'hidden');
    await page.screenshot({ path: test.info().outputPath('blur.png') });
    await away();

    await popup.bringToFront();
    await row('미리보기 이미지').click();
    await expect(input('미리보기 이미지')).not.toBeChecked();
    await expect(input('미리보기 흐리게')).toBeDisabled();
    await page.bringToFront();
    requests = [];
    await link('v-two').hover();
    await page.waitForTimeout(400);
    await expect(box()).toHaveCount(0);
    expect(requests).toEqual([]);

    await popup.bringToFront();
    await row('품번 링크').click();
    await expect(input('미리보기 이미지')).toBeDisabled();
    await expect(input('미리보기 흐리게')).toBeDisabled();
    await expect(input('품번 링크')).toBeEnabled();
  } finally {
    await popup.evaluate(() => chrome.storage.sync.clear());
    await popup.close();
  }
});

test('뜬 채로 설정이 바뀌면 닫힌다', async () => {
  await link('v-one').hover();
  await expect(box()).toBeVisible();
  try {
    await set({ productPreview: false });
    await expect(box()).toHaveCount(0);
  } finally {
    await set({ productPreview: true });
  }
});

test('화면 확인용 사진', async () => {
  for (const theme of ['light', 'dark']) {
    await page.evaluate((dark) => document.documentElement.classList.toggle('dark', dark), theme === 'dark');
    await link('v-one').hover();
    await expect(box()).toBeVisible();
    await page.screenshot({ path: test.info().outputPath(`preview-${theme}.png`) });
    await away();
  }
});
