// 품번 미리보기 E2E: 품번 링크에 커서를 올리면 대표 이미지가 뜨는지 확인한다.
// 외부 사이트에는 접속하지 않는다. 이미지 요청은 가로채서 저장소의 아이콘으로 답하고, 보낸 내용을 기록한다.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { test, expect, chromium } = require('@playwright/test');

const ROOT = path.resolve(__dirname, '..', '..');
const POST_URL = 'https://kone.gg/s/e2e/preview-post';
const IMAGE = 'https://img.dlsite.jp/modpub/images2/work/doujin/RJ072000/RJ071591_img_main.jpg';
const WORK_URL = 'https://www.dlsite.com/maniax/work/=/product_id/RJ071591.html';
const PNG = fs.readFileSync(path.join(ROOT, 'icons', 'icon-128.png'));

const POST_HTML = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><style>
  body { margin: 0; padding: 16px; font: 15px/1.6 system-ui, sans-serif; }
  html.dark body { background: #0b0b0c; color: #e4e4e7; }
</style></head><body>
<div id="post-article"><header><h1>작품 소개</h1></header><div class="article-prose">
  <p id="v-one">추천작 RJ071591 입니다</p>
  <p id="v-two">다른 작품 VJ015443</p>
  <p id="v-own"><a href="https://www.dlsite.com/maniax/work/=/product_id/RJ071591.html">RJ071591</a></p>
  <p id="v-other"><a href="https://example.com/file">[자막] rj071591 받기</a></p>
  <p id="v-missing">없는 작품 RJ999999</p>
  <p id="v-slow">느린 작품 RJ01000001</p>
  <p id="v-chip">${Buffer.from('작품 번호는 RJ071591 입니다').toString('base64')}</p>
  <p id="v-right" style="text-align: right">RJ071591</p>
  <p id="v-plain">다른 글</p>
  <p id="v-low" style="position: fixed; bottom: 4px; left: 16px; margin: 0; z-index: 1">RJ071591</p>
  <p id="v-url"><a href="${WORK_URL}">${WORK_URL}</a></p>
  <p id="v-card">${Buffer.from(WORK_URL).toString('base64')}</p>
  <p id="v-label"><a href="${WORK_URL}" title="원래 설명">작품 보러 가기</a></p>
  <p id="v-sentence">${Buffer.from(`판매처: ${WORK_URL} 참고`).toString('base64')}</p>
  <p id="v-top"><a href="https://www.dlsite.com/maniax/">DLsite</a></p>
  <p id="v-topcard">${Buffer.from('https://www.dlsite.com/maniax/').toString('base64')}</p>
  <div id="v-scroller" style="height: 40px; overflow: auto"><div style="height: 400px"></div></div>
  <div style="height: 3000px"></div>
</div></div>
<div id="svelte-announcer"></div></body></html>`;

/** @type {import('@playwright/test').BrowserContext} */
let ctx;
/** @type {import('@playwright/test').Page} */
let page;
let optionsUrl;
/** 이미지 서버가 받은 요청 */
let requests = [];
/** 느린 이미지를 내보내는 함수 */
let releaseSlow = () => {};
/** 이미지 서버가 보내는 그림 */
let picture = PNG;

/** 보낼 그림을 이 크기로 바꾼다. */
async function usePicture(width, height) {
  const data = await page.evaluate(([w, h]) => {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    canvas.getContext('2d').fillRect(0, 0, w, h);
    return canvas.toDataURL('image/png').split(',')[1];
  }, [width, height]);
  picture = Buffer.from(data, 'base64');
}

const link = (id) => page.locator(`#${id} a.b64d-product`);
const box = () => page.locator('.b64d-preview');
const image = () => page.locator('.b64d-preview img');
const away = () => page.locator('#v-plain').hover();
const clear = () => ctx.serviceWorkers()[0].evaluate(() => chrome.storage.sync.clear());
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
    return route.fulfill({ status: 200, headers, contentType: 'image/png', body: picture }).catch(() => {});
  });
  const worker = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
  optionsUrl = `chrome-extension://${new URL(worker.url()).hostname}/src/options/options.html`;
});

test.afterAll(async () => {
  await ctx?.close();
});

test.beforeEach(async () => {
  requests = [];
  picture = PNG;
  await clear();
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

test('작성자가 링크를 건 품번에서도 뜬다', async () => {
  for (const id of ['v-own', 'v-other']) {
    await page.locator(`#${id} a`).hover();
    await expect(box()).toBeVisible();
    await expect(image()).toHaveAttribute('src', IMAGE);
    await away();
    await expect(box()).toHaveCount(0);
  }
});

test('작품 페이지로 가는 링크면 글자가 주소나 다른 글이어도 뜨고, 풀린 주소에서도 뜬다', async () => {
  for (const id of ['v-url', 'v-label', 'v-card', 'v-sentence']) {
    const a = page.locator(`#${id} a`);
    await a.hover();
    await expect(box(), id).toBeVisible();
    await expect(image(), id).toHaveAttribute('src', IMAGE);
    await expect(a, id).toHaveAttribute('href', WORK_URL);
    await expect(a, id).not.toHaveAttribute('data-b64d-site'); // 이름표는 품번만 적힌 링크에 붙인다
    await away();
    await expect(box()).toHaveCount(0);
  }
  // 확장이 만든 링크는 브라우저의 설명 글이 이미지와 겹치지 않게 비우고, 작성자가 단 설명은 그대로 둔다
  for (const id of ['v-card', 'v-sentence']) await expect(page.locator(`#${id} a`)).toHaveAttribute('title', '');
  await expect(page.locator('#v-label a')).toHaveAttribute('title', '원래 설명');

  // 작품 페이지가 아닌 DLsite 링크에는 뜨지 않는다
  requests = [];
  for (const id of ['v-top', 'v-topcard']) {
    await page.locator(`#${id} a`).hover();
    await page.waitForTimeout(400);
    await expect(box(), id).toHaveCount(0);
  }
  expect(requests).toEqual([]);

  // 페이지가 주소를 다른 곳으로 바꾸면 따라간다
  const label = page.locator('#v-label a');
  await label.evaluate((a) => { a.href = 'https://example.com/moved'; });
  await expect(label).not.toHaveAttribute('data-b64d-product');
  await label.evaluate((a) => { a.href = 'https://www.dlsite.com/pro/work/=/product_id/VJ015443.html'; });
  await expect(label).toHaveAttribute('data-b64d-product', 'VJ015443');
});

test('작품 링크를 끄면 작품 페이지로 가는 링크에서도 뜨지 않고, 풀린 주소는 그대로 링크다', async () => {
  const ids = ['v-url', 'v-card', 'v-sentence'];
  for (const id of ids) await expect(page.locator(`#${id} a`), id).toHaveAttribute('data-b64d-product', 'RJ071591');
  try {
    // 미리보기만 꺼도 풀린 주소의 설명 글(잘린 주소를 볼 수 있다)이 돌아온다
    await set({ productPreview: false });
    for (const id of ['v-card', 'v-sentence']) await expect(page.locator(`#${id} a`), id).toHaveAttribute('title', WORK_URL);

    await set({ productLinks: false, productPreview: true });
    for (const id of ids) {
      await expect(page.locator(`#${id} a`), id).not.toHaveAttribute('data-b64d-product');
      await expect(page.locator(`#${id} a`), id).toHaveAttribute('href', WORK_URL);
    }
    for (const id of ids) {
      await page.locator(`#${id} a`).hover();
      await page.waitForTimeout(400);
      await expect(box(), id).toHaveCount(0);
    }
    expect(requests).toEqual([]);
  } finally {
    await ctx.serviceWorkers()[0].evaluate(() => chrome.storage.sync.clear());
  }
});

test('떠 있는 동안 페이지가 링크의 글자나 주소를 바꾸면 닫힌다', async () => {
  const a = page.locator('#v-other a');
  for (const change of [
    (node) => { node.firstChild.data = '받기'; },
    (node) => { node.firstChild.data = 'VJ015443'; },
    (node) => { node.removeAttribute('href'); },
  ]) {
    await a.evaluate((node) => {
      node.href = 'https://example.com/file';
      node.firstChild.data = 'RJ071591';
    });
    await expect(a).toHaveAttribute('data-b64d-product', 'RJ071591');
    await a.hover();
    await expect(box()).toBeVisible();
    await a.evaluate(change);
    await expect(box()).toHaveCount(0);
    await away();
  }
  await expect(a).not.toHaveAttribute('data-b64d-product'); // 링크가 아니게 되면 속성도 남기지 않는다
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

test('설정: 처음부터 켜져 있고, 미리보기의 크기와 흐림을 고르며, 끄면 이미지를 받지 않고, 꺼진 설정에 딸린 것은 막힌다', async () => {
  const options = await ctx.newPage();
  const stored = () => options.evaluate(() => chrome.storage.sync.get(null));
  try {
    await clear();
    await options.goto(optionsUrl);
    await expect(options.locator('#products .title')).toHaveText(['작품 링크 (RJ·VJ·BJ)', '미리보기', '흐림']);
    const preview = options.getByRole('combobox', { name: '미리보기' });
    await expect(preview.locator('option')).toHaveText(['끔', '작게', '원본 크기']);
    await expect(preview).toHaveAccessibleDescription('커서를 올리면 DLsite에서 이미지를 받습니다');
    const level = options.locator('#blur-level');
    const shown = options.locator('#blur-level-value');
    // 고른 적이 없으면 작게 보인다
    await expect(preview).toHaveValue('small');
    await expect(level).toBeEnabled();
    expect(await stored()).toEqual({});
    await page.bringToFront();
    await page.reload(); // 저장된 설정 없이 페이지를 처음 열 때를 본다
    await link('v-one').hover();
    await expect(box()).toBeVisible();
    await away();

    // 직접 끈 것은 페이지를 새로 열어도 남고, 커서를 올려도 이미지를 받지 않는다. 품번은 그대로 링크다
    await options.bringToFront();
    await preview.selectOption('끔');
    await expect.poll(stored).toEqual({ productPreview: false });
    await expect(level).toBeDisabled();
    await page.bringToFront();
    requests = [];
    await page.reload();
    await expect(link('v-one')).toHaveCount(1);
    for (const a of [link('v-one'), page.locator('#v-url a'), page.locator('#v-card a')]) {
      await a.hover();
      await page.waitForTimeout(400);
      await expect(box()).toHaveCount(0);
    }
    expect(requests).toEqual([]);
    await away();

    await options.bringToFront();
    await preview.selectOption('작게');
    await expect.poll(stored).toEqual({ productPreview: true, productFullSize: false });
    await expect(level).toBeEnabled();
    await expect(level).toHaveValue('0');
    await expect(level).toHaveAttribute('aria-valuetext', '끔');
    await expect(shown).toHaveText('끔');

    /** 미리보기에 걸린 흐림(px) */
    const blur = async () => {
      await page.bringToFront();
      await link('v-one').hover();
      await expect(box()).toBeVisible();
      await expect(box()).toHaveCSS('overflow', 'hidden');
      const filter = await image().evaluate((img) => getComputedStyle(img).filter);
      await away();
      await options.bringToFront();
      return Number(filter.match(/^blur\((\d+)px\)$/)?.[1] ?? 0);
    };
    expect(await blur()).toBe(0);
    await level.focus();
    await options.keyboard.press('End');
    await expect(shown).toHaveText('10');
    await expect.poll(blur).toBe(4); // 128px 이미지의 3%
    await level.focus();
    await options.keyboard.press('PageDown');
    await options.keyboard.press('ArrowLeft');
    await expect(level).toHaveAttribute('aria-valuetext', await shown.textContent());
    const last = Number(await level.inputValue());
    expect(last).toBeGreaterThan(0);
    await expect.poll(stored).toEqual({ productPreview: true, productFullSize: false, productBlur: true, productBlurLevel: last });
    await options.screenshot({ path: test.info().outputPath('options.png') });
    // 맨 왼쪽은 끔이고, 고른 정도는 남긴다
    await options.keyboard.press('Home');
    await expect(shown).toHaveText('끔');
    await expect.poll(stored).toEqual({ productPreview: true, productFullSize: false, productBlur: false, productBlurLevel: last });
    await expect.poll(blur).toBe(0);

    await preview.selectOption('원본 크기');
    await expect.poll(async () => (await stored()).productFullSize).toBe(true);
    await preview.selectOption('끔');
    await expect(level).toBeDisabled();
    await page.bringToFront();
    requests = [];
    await link('v-two').hover();
    await page.waitForTimeout(400);
    await expect(box()).toHaveCount(0);
    expect(requests).toEqual([]);

    // 미리보기가 켜진 채로 품번 링크만 꺼도 딸린 것이 모두 막힌다
    await options.bringToFront();
    await preview.selectOption('작게');
    await expect(level).toBeEnabled();
    await expect.poll(async () => (await stored()).productFullSize).toBe(false);
    const links = options.locator('input[data-key="productLinks"]');
    await links.click();
    await expect(level).toBeDisabled();
    await expect(preview).toBeDisabled();
    await expect(preview).toHaveValue('small');
    await expect(links).toBeEnabled();
    await options.screenshot({ path: test.info().outputPath('options-off.png') });
  } finally {
    await options.evaluate(() => chrome.storage.sync.clear());
    await options.close();
  }
});

test('원본 크기로 보기: 기본은 320px까지 줄이고, 켜면 그대로 보이되 화면을 넘지 않으며 링크를 가리지 않는다', async () => {
  const size = () => image().evaluate((img) => [img.offsetWidth, img.offsetHeight]);
  await usePicture(560, 420);
  await link('v-one').hover();
  await expect(box()).toBeVisible();
  expect(await size()).toEqual([320, 240]);
  await away();
  try {
    await set({ productFullSize: true, productBlur: true });
    await page.waitForTimeout(100);
    await link('v-one').hover();
    await expect(box()).toBeVisible();
    expect(await size()).toEqual([560, 420]);
    await expect(image()).toHaveCSS('filter', 'blur(8px)'); // 크게 보여도 같은 비율로 흐리다
    await away();

    // 위아래에 자리가 없으면 옆에 띄운다
    await page.setViewportSize({ width: 1200, height: 500 });
    await link('v-two').hover();
    await expect(box()).toBeVisible();
    const [a, b] = [await link('v-two').boundingBox(), await box().boundingBox()];
    expect(b.x).toBeGreaterThanOrEqual(a.x + a.width);
    expect(b.y).toBeGreaterThanOrEqual(0);
    expect(b.y + b.height).toBeLessThanOrEqual(500);
    await away();

    // 화면보다 크면 비율을 지키며 줄인다
    await page.setViewportSize({ width: 400, height: 300 });
    await page.locator('#v-one').hover({ position: { x: 1, y: 1 } });
    await link('v-one').hover();
    await expect(box()).toBeVisible();
    const small = await box().boundingBox();
    expect(small.width).toBeLessThanOrEqual(400 - 16);
    expect(small.height).toBeLessThanOrEqual(300 - 16);
    const [w, h] = await size();
    expect(w / h).toBeCloseTo(560 / 420, 1);
  } finally {
    await ctx.serviceWorkers()[0].evaluate(() => chrome.storage.sync.clear());
  }
});

test('원본 크기로 보기: 화면보다 넓은 이미지가 세로 스크롤바에 가려지지 않는다', async () => {
  try {
    await set({ productFullSize: true });
    await page.setViewportSize({ width: 1000, height: 700 });
    await usePicture(1200, 400);
    await page.waitForTimeout(100);
    await link('v-one').hover();
    await expect(box()).toBeVisible();
    expect(await image().evaluate((img) => img.naturalWidth)).toBe(1200);
    const wide = await box().boundingBox();
    const visible = await page.evaluate(() => document.documentElement.clientWidth);
    expect(visible).toBeLessThan(1000); // 스크롤바가 자리를 차지하는 화면이다
    expect(wide.x).toBeGreaterThanOrEqual(8);
    expect(wide.x + wide.width).toBeLessThanOrEqual(visible - 8);
  } finally {
    await ctx.serviceWorkers()[0].evaluate(() => chrome.storage.sync.clear());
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
