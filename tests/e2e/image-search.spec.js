// 이미지 검색 메뉴. 브라우저의 우클릭 메뉴는 Playwright로 누를 수 없어서, 서비스 워커에 누른 이벤트를 넣는다.
const path = require('node:path');
const { test, expect, chromium } = require('@playwright/test');
const { menuItems } = require('../../src/lib/image-search.js');

const ROOT = path.join(__dirname, '..', '..');
/** 코네 이미지 주소. madeAgo초 전에 만든 것이다. */
const image = (madeAgo = 0, sign = 'ab%2Bcd%2Fef%3D') => `https://images.test/0123abcd?v=${Math.floor(Date.now() / 1000) - madeAgo}-${sign}`;
const IDS = menuItems().map((item) => item.id);
/** 코네가 답하는 글의 본문 */
let body = '';
const html = () => `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>코네</title></head><body><div id="svelte-announcer"></div>${body}</body></html>`;

let context;
let worker;
let extensionId;
/** 코네가 아닌 곳에 간 요청 */
let visits;
/** 코네에 간 요청의 수 */
let koneRequests;

test.beforeEach(async () => {
  visits = [];
  koneRequests = 0;
  body = '<p>본문</p>';
  context = await chromium.launchPersistentContext('', {
    headless: false,
    args: [`--disable-extensions-except=${ROOT}`, `--load-extension=${ROOT}`, '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1'],
  });
  await context.route((url) => /^(https?|wss?):$/.test(url.protocol), (route) => {
    const request = route.request();
    if (new URL(request.url()).hostname === 'kone.gg') koneRequests++;
    else visits.push({ url: request.url(), referer: request.headers().referer });
    return route.fulfill({ contentType: 'text/html', body: html() });
  });
  worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
  extensionId = new URL(worker.url()).host;
});
test.afterEach(() => context.close());

/** 지금 있는 메뉴 항목. 목록을 읽는 API가 없어서, 없는 항목을 바꾸면 오류가 나는 것으로 알아낸다. */
const menu = () => worker.evaluate(async (ids) => {
  const found = [];
  for (const id of ids) await chrome.contextMenus.update(id, {}).then(() => found.push(id), () => {});
  return found;
}, IDS);

/** 코네 탭에서 메뉴를 누른 것처럼 한다. */
const pick = (menuItemId, srcUrl, changes = {}) => worker.evaluate(async ([info, changed]) => {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  chrome.contextMenus.onClicked.dispatch(info, { ...tab, ...changed });
}, [{ menuItemId, srcUrl }, changes]);

/** 메뉴에서 사이트를 고르고, 열린 검색 탭을 돌려준다. changes: 누른 탭의 정보 중 바꿀 것 */
async function search(menuItemId, srcUrl, changes) {
  const opened = context.waitForEvent('page');
  await pick(menuItemId, srcUrl, changes);
  const tab = await opened;
  await tab.waitForURL((url) => url.protocol === 'https:'); // 처음에는 about:blank다
  return tab;
}

test('고른 사이트를 바로 옆 새 탭에서 열고, 보던 글의 주소는 보내지 않는다', async () => {
  await expect.poll(menu).toEqual(IDS);
  const page = await context.newPage();
  await page.goto('https://kone.gg/s/test/a');
  const last = await context.newPage();
  await last.goto('https://kone.gg/s/test/b');
  await page.bringToFront();
  expect(visits).toEqual([]);
  const before = koneRequests;

  const src = image(60);
  const tab = await search('image-search:yandex', src);
  const url = new URL(tab.url());
  expect(url.origin).toBe('https://yandex.com');
  expect(url.searchParams.get('url')).toBe(src);
  expect(koneRequests).toBe(before); // 만료되지 않은 주소는 새로 받지 않는다
  expect(visits).toEqual([{ url: tab.url(), referer: undefined }]);
  const tabs = await worker.evaluate(async () => (await chrome.tabs.query({ lastFocusedWindow: true })).map((t) => t.active));
  expect(tabs.slice(-3)).toEqual([false, true, false]); // 글, 검색, 뒤에 있던 글
});

test('만료된 이미지 주소는 코네에서 새로 받고, 받지 못하면 원래 주소로 연다', async () => {
  const page = await context.newPage();
  await page.goto('https://kone.gg/s/test/a');
  await expect(page.locator('html')).toHaveAttribute('data-b64d', 'on');
  const old = image(11 * 60);
  const fresh = image(0, 'new%2Bsign%3D');
  body = `<button><img src="${fresh}" alt=""></button>`;
  const found = await search('image-search:google', old);
  expect(new URL(found.url()).searchParams.get('url')).toBe(fresh);

  body = '<p>지워진 글입니다</p>';
  await page.bringToFront();
  const notFound = await search('image-search:google', old);
  expect(new URL(notFound.url()).searchParams.get('url')).toBe(old);
});

test('새 주소를 기다리는 동안 보던 탭이 닫혀도 검색 탭을 연다', async () => {
  const page = await context.newPage();
  await page.goto('https://kone.gg/s/test/a');
  const src = image(11 * 60);
  const tab = await search('image-search:bing', src, { id: 999_999_999 }); // 없는 탭
  expect(new URL(tab.url()).searchParams.get('q')).toBe(`imgurl:${src}`);
});

test('밖에서 열 수 없는 이미지는 검색하지 않는다', async () => {
  const page = await context.newPage();
  await page.goto('https://kone.gg/s/test/a');
  const before = context.pages().length;
  await pick('image-search:google', 'data:image/png;base64,AAAA');
  await page.waitForTimeout(300);
  expect(context.pages()).toHaveLength(before);
  expect(visits).toEqual([]);
});

test('설정에서 끄면 메뉴가 없어지고 다시 켜면 돌아온다', async () => {
  await expect.poll(menu).toEqual(IDS);
  const options = await context.newPage();
  await options.goto(`chrome-extension://${extensionId}/src/options/options.html`);
  const toggle = options.getByRole('checkbox', { name: /우클릭으로 이미지 검색/ });
  await expect(toggle).toBeChecked();
  await toggle.click();
  await expect.poll(menu).toEqual([]);
  // 빠르게 껐다 켜도 마지막 상태로 남는다
  for (let i = 0; i < 5; i++) await toggle.click();
  await expect(toggle).toBeChecked();
  await expect.poll(menu).toEqual(IDS);
  await options.waitForTimeout(300);
  expect(await menu()).toEqual(IDS);
});
