// 이미지 우클릭 메뉴: 첫 번째는 확장의 메뉴, 이어서 한 번 더 누르면 브라우저 메뉴
const fs = require('node:fs');
const path = require('node:path');
const { test, expect, chromium } = require('@playwright/test');
const { SITES } = require('../../src/lib/image-search.js');

const ROOT = path.join(__dirname, '..', '..');
const PNG = fs.readFileSync(path.join(ROOT, 'icons', 'icon-128.png'));
const IMAGE_HOST = 'images.test';
/** 코네 이미지 주소. madeAgo초 전에 만든 것이다. */
const image = (madeAgo = 0, sign = 'ab%2Bcd%2Fef%3D') => `https://${IMAGE_HOST}/0123abcd?v=${Math.floor(Date.now() / 1000) - madeAgo}-${sign}`;
const img = (id, src, size = 120) => `<img id="${id}" src="${src}" alt="" width="${size}" height="${size}">`;
/** 코네가 답하는 글의 본문 */
let body = '';
const html = () => `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>코네</title><link rel="icon" href="data:,"></head>
  <body><div id="svelte-announcer"></div>${body}</body></html>`;

let context;
let worker;
/** 코네와 이미지 서버가 아닌 곳에 간 요청 */
let visits;
/** 코네에 간 요청의 수 */
let koneRequests;

test.beforeEach(async () => {
  visits = [];
  koneRequests = 0;
  body = '';
  context = await chromium.launchPersistentContext('', {
    headless: false,
    args: [`--disable-extensions-except=${ROOT}`, `--load-extension=${ROOT}`, '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1'],
  });
  await context.route((url) => /^(https?|wss?):$/.test(url.protocol), (route) => {
    const request = route.request();
    const { hostname } = new URL(request.url());
    if (hostname === IMAGE_HOST) return route.fulfill({ contentType: 'image/png', body: PNG });
    if (hostname === 'kone.gg') koneRequests++;
    else visits.push({ url: request.url(), referer: request.headers().referer });
    return route.fulfill({ contentType: 'text/html', body: html() });
  });
  worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
});
test.afterEach(() => context.close());

/** content를 본문으로 한 코네 글을 연다. 확장이 막지 않은 우클릭의 대상을 window.nativeMenus에 적는다. */
async function openPost(content) {
  body = content;
  const page = await context.newPage();
  await page.goto('https://kone.gg/s/test/a');
  await expect(page.locator('html')).toHaveAttribute('data-b64d', 'on');
  await expect(page.locator('html')).toHaveAttribute('data-b64d-color', /./); // 설정을 다 읽었다
  await page.evaluate(() => {
    window.nativeMenus = [];
    window.addEventListener('contextmenu', (e) => {
      window.nativeMenus.push(e.defaultPrevented ? 'prevented' : e.target.id);
      e.preventDefault(); // 진짜 브라우저 메뉴가 떠서 테스트를 멈추지 않게 한다
    });
  });
  return page;
}
const native = (page) => page.evaluate(() => window.nativeMenus.splice(0));
const menuOf = (page) => page.getByRole('dialog', { name: '이미지 메뉴' });
const rightClick = (page, id, options = {}) => page.locator(`#${id}`).click({ button: 'right', ...options });

/** 이미지를 우클릭하고 사이트를 골라, 열린 검색 탭을 돌려준다. */
async function search(page, id, name) {
  await rightClick(page, id);
  const opened = context.waitForEvent('page');
  await menuOf(page).getByRole('button', { name }).click();
  const tab = await opened;
  await tab.waitForURL((url) => url.protocol === 'https:'); // 처음에는 about:blank다
  return tab;
}

test('첫 번째 우클릭은 확장의 메뉴, 이어서 한 번 더 누르면 브라우저 메뉴다', async () => {
  const page = await openPost(`<div id="post-article"><header><a href="/u/fake_user_01"><span id="nick">가짜닉네임1</span></a></header></div>
    <button>${img('a', image(), 300)}</button><button>${img('b', 'https://images.test/other')}</button>`);
  const menu = menuOf(page);
  // 같은 자리, 메뉴 위, 메뉴 밖의 같은 이미지
  for (const position of [{ x: 20, y: 20 }, { x: 60, y: 60 }, { x: 5, y: 5 }]) {
    await rightClick(page, 'a', { position: { x: 20, y: 20 } });
    await expect(menu.getByRole('button')).toHaveText(SITES.map((site) => site.name));
    expect(await native(page)).toEqual([]);
    const box = await page.locator('#a').boundingBox();
    await page.mouse.click(box.x + position.x, box.y + position.y, { button: 'right' });
    await expect(menu).toHaveCount(0);
    expect(await native(page)).toEqual(['a']);
  }

  // 다른 이미지나 닉네임으로 옮기면 그것의 첫 번째 우클릭이다
  await rightClick(page, 'nick');
  await expect(page.getByRole('dialog', { name: '사용자 메뉴' })).toBeVisible();
  await rightClick(page, 'b');
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await expect(menu).toBeVisible();
  await rightClick(page, 'nick');
  await expect(page.getByRole('dialog', { name: '사용자 메뉴' })).toBeVisible();
  await expect(menu).toHaveCount(0);
  expect(await native(page)).toEqual([]);
  await page.keyboard.press('Escape');

  // 메뉴가 열린 동안 같은 요소가 다른 이미지로 바뀌면 그 이미지의 첫 번째 우클릭이다
  await rightClick(page, 'b');
  await page.locator('#b').evaluate(async (el) => {
    el.src = 'https://images.test/changed';
    await el.decode();
  });
  await rightClick(page, 'b', { position: { x: 2, y: 2 } });
  await expect(menu).toBeVisible();
  expect(await native(page)).toEqual([]);
  await page.keyboard.press('Escape');

  // Shift를 누르면 처음부터 브라우저 메뉴
  await rightClick(page, 'a', { modifiers: ['Shift'] });
  await expect(menu).toHaveCount(0);
  expect(await native(page)).toEqual(['a']);
  expect(visits).toEqual([]);
});

test('고른 사이트를 바로 옆 새 탭에서 열고, 보던 글의 주소는 보내지 않는다', async () => {
  const src = image(60);
  const page = await openPost(img('a', src));
  const last = await context.newPage();
  await last.goto('https://kone.gg/s/test/b');
  await page.bringToFront();
  const before = koneRequests;

  const tab = await search(page, 'a', 'Yandex');
  await expect(menuOf(page)).toHaveCount(0);
  const url = new URL(tab.url());
  expect(url.origin).toBe('https://yandex.com');
  expect(url.searchParams.get('url')).toBe(src);
  expect(visits).toEqual([{ url: tab.url(), referer: undefined }]);
  expect(await tab.evaluate(() => [window.opener, document.referrer])).toEqual([null, '']);
  expect(koneRequests).toBe(before); // 만료되지 않은 주소는 새로 받지 않는다
  const tabs = await worker.evaluate(async () => (await chrome.tabs.query({ lastFocusedWindow: true })).map((t) => t.active));
  expect(tabs.slice(-3)).toEqual([false, true, false]); // 글, 검색, 뒤에 있던 글
});

test('만료된 이미지 주소는 코네에서 새로 받고, 받지 못하면 원래 주소로 연다', async () => {
  const old = image(11 * 60);
  const fresh = image(0, 'new%2Bsign%3D');
  const page = await openPost(img('a', old));
  body = `<button>${img('a', fresh)}</button>`;
  // 사이트를 고르기 전에는 아무 데도 묻지 않는다. 페이지의 스크립트가 누른 것도 고른 것이 아니다
  const before = koneRequests;
  await rightClick(page, 'a');
  await menuOf(page).getByRole('button').first().evaluate((el) => el.click());
  await page.waitForTimeout(300);
  expect([koneRequests, visits]).toEqual([before, []]);
  await page.keyboard.press('Escape');
  const found = await search(page, 'a', 'Google 렌즈');
  expect(new URL(found.url()).searchParams.get('url')).toBe(fresh);

  body = '<p>지워진 글입니다</p>';
  await page.bringToFront();
  const notFound = await search(page, 'a', 'Google 렌즈');
  expect(new URL(notFound.url()).searchParams.get('url')).toBe(old);
});

test('이미지를 크게 본 창(모달)에서도 메뉴를 쓸 수 있고, 메뉴를 쓰는 동안 창이 닫히지 않는다', async () => {
  const src = image();
  const page = await openPost(`<dialog id="viewer" style="position: fixed; inset: 0; width: 100%; height: 100%">${img('a', src, 300)}</dialog>`);
  await page.evaluate(() => {
    const viewer = document.getElementById('viewer');
    viewer.showModal();
    for (const type of ['pointerdown', 'click']) viewer.addEventListener(type, (e) => { if (e.button === 0) viewer.close(); });
  });
  const viewer = page.locator('#viewer');

  await rightClick(page, 'a');
  await expect(menuOf(page).getByRole('button').first()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menuOf(page)).toHaveCount(0);
  await expect(viewer).toBeVisible();

  const tab = await search(page, 'a', 'ascii2d');
  expect(decodeURIComponent(new URL(tab.url()).pathname)).toBe(`/search/url/${src}`);
  await page.bringToFront();
  await expect(viewer).toBeVisible();

  await rightClick(page, 'a');
  await rightClick(page, 'a');
  expect(await native(page)).toEqual(['a']);
  // 메뉴가 없을 때의 Escape는 원래대로 창을 닫는다
  await page.keyboard.press('Escape');
  await expect(viewer).toBeHidden();
});

test('아이콘, 코네의 다른 화면으로 가는 링크, 불러오지 못했거나 밖에서 열 수 없는 이미지는 가로채지 않는다', async () => {
  const data = `data:image/png;base64,${PNG.toString('base64')}`;
  const page = await openPost(`${img('icon', 'https://images.test/icon', 20)}<a href="/s/test/b">${img('thumbnail', image())}</a>${img('data', data)}${img('broken', '#')}
    <p id="text">본문</p><a href="https://example.com/">${img('linked', 'https://images.test/linked')}</a>`);
  for (const id of ['icon', 'thumbnail', 'data', 'broken', 'text']) {
    await rightClick(page, id);
    expect(await native(page)).toEqual([id]);
  }
  await expect(menuOf(page)).toHaveCount(0);
  await rightClick(page, 'linked');
  await expect(menuOf(page)).toBeVisible();
});

test('설정에서 끄면 바로 브라우저 메뉴가 나오고, 다시 켜면 돌아온다', async () => {
  const page = await openPost(img('a', image()));
  const options = await context.newPage();
  await options.goto(`chrome-extension://${new URL(worker.url()).host}/src/options/options.html`);
  const toggle = options.getByRole('checkbox', { name: /우클릭으로 이미지 검색/ });
  await expect(toggle).toBeChecked();
  /** 처음 우클릭했을 때 브라우저 메뉴가 나오는지 */
  const firstIsNative = async () => {
    await page.keyboard.press('Escape');
    await rightClick(page, 'a');
    return (await native(page)).length === 1;
  };
  expect(await firstIsNative()).toBe(false);
  await toggle.click();
  await expect.poll(firstIsNative).toBe(true);
  await expect(menuOf(page)).toHaveCount(0);
  await toggle.click();
  await expect.poll(firstIsNative).toBe(false);
  await expect(menuOf(page)).toBeVisible();
});
