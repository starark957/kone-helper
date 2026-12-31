// E2E: 글 목록 자동 새로고침. 새 글이 자동으로 나타나는지, 켜고 끄는 설정, 멈춰야 하는 곳, 실패했을 때를 확인한다.
// 확장을 임시 폴더에 복사해 새로고침 주기만 짧게 바꿔서 연다. 외부 사이트에는 접속하지 않는다.
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test, expect, chromium } = require('@playwright/test');
const { articleId } = require('../../src/lib/article-list.js');
const { uuid, encodeList } = require('../fixtures/article-list.js');

const ROOT = path.resolve(__dirname, '..', '..');
const LIST_URL = 'https://kone.gg/s/live';
const LIST_API = 'https://api.kone.gg/v1/article/list';
/** 확장의 1초를 이만큼으로 줄인다. */
const SECOND_MS = 40;
/** 테스트에서 쓰는 주기(10초). 기본값(자동)은 글이 올라온 시각에 따라 달라진다. */
const INTERVAL_MS = SECOND_MS * 10;
/** 새로고침이 몇 번은 돌았을 시간 */
const SOME_ROUNDS_MS = INTERVAL_MS * 4;
const LINE = '[data-b64d-new-line]';

let dir;
/** @type {import('@playwright/test').BrowserContext} */
let context;
let extensionId;
/** @type {import('@playwright/test').Page} */
let page;
/** @type {import('@playwright/test').Page} */
let popup;

/** 서버에 있는 글 번호(최신순)와 글마다의 댓글 수, 받은 요청 수, 요청을 받은 시각. fail이면 실패로, delay면 그만큼 늦게, garbage면 읽을 수 없는 형식으로 답한다.
 * every는 글이 올라온 간격(초)이고, embed면 처음 연 화면의 응답을 코네처럼 HTML에 넣는다. */
let server;

const id = (n) => articleId(uuid(n));
const authorOf = (n) => ({ id: `fake_${n}`, nick: `가짜${n}` });
const rowsOf = (posts) => posts.map((n) => [id(n), `글 ${n}`, authorOf(n).nick, server.comments[n] ?? 0]);
const encode = (posts) => Buffer.from(encodeList(posts.map((n, i) => ({
  uuid: uuid(n),
  author: n % 5 === 0 ? null : authorOf(n), // 작성자가 없는 글도 섞는다
  posted: Date.now() - (i + 1) * server.every * 1000,
}))));
/** 코네가 HTML에 넣어 보내는 목록 응답. 페이지가 시작하면서 지운다. */
const embedded = (posts) => `<script type="application/json" data-sveltekit-fetched data-url="${LIST_API}" data-b64>${JSON.stringify({ body: encode(posts).toString('base64') })}</script>`;
const listOf = (p) => ({ 2: [2, 1], empty: [] })[p] ?? server.posts;

async function reply(route) {
  server.requests++;
  server.times.push(Date.now());
  if (server.delay) await new Promise((resolve) => setTimeout(resolve, server.delay));
  if (server.fail) return server.fail === 'offline' ? route.abort() : route.fulfill({ status: 500, headers: { 'access-control-allow-origin': 'https://kone.gg', 'access-control-allow-credentials': 'true' } });
  const posts = listOf(route.request().postData());
  return route.fulfill({
    status: 200,
    contentType: 'application/sef',
    headers: {
      'access-control-allow-origin': 'https://kone.gg',
      'access-control-allow-credentials': 'true',
      'access-control-expose-headers': 'x-rows',
      'x-rows': encodeURIComponent(JSON.stringify(rowsOf(posts))),
    },
    body: server.garbage ? Buffer.from([1, 2, 3]) : encode(posts),
  });
}

test.beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kone-helper-e2e-'));
  for (const name of ['manifest.json', 'icons', 'src']) fs.cpSync(path.join(ROOT, name), path.join(dir, name), { recursive: true });
  const file = path.join(dir, 'src', 'content', 'auto-refresh.js');
  const code = fs.readFileSync(file, 'utf8');
  const fast = code.replace('const SECOND_MS = 1000;', `const SECOND_MS = ${SECOND_MS};`);
  expect(fast).not.toBe(code);
  fs.writeFileSync(file, fast);

  context = await chromium.launchPersistentContext('', {
    headless: false,
    args: [`--disable-extensions-except=${dir}`, `--load-extension=${dir}`, '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1'],
  });
  const fixture = fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', 'live-list.html'), 'utf8');
  await context.route((url) => /^(https?|wss?):$/.test(url.protocol), (route) => {
    const url = new URL(route.request().url());
    if (url.href === LIST_API) return reply(route);
    if (url.origin === 'https://kone.gg' && url.pathname.startsWith('/s/')) {
      const rows = JSON.stringify(rowsOf(listOf(url.searchParams.get('p'))));
      return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: fixture.replace('FIRST_ROWS', () => rows).replace('</body>', () => `${server.embed ? embedded(listOf(url.searchParams.get('p'))) : ''}</body>`) });
    }
    return route.abort('blockedbyclient');
  });
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  extensionId = new URL(worker.url()).host;
});

test.afterAll(async () => {
  await context?.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

test.beforeEach(async () => {
  server = { posts: [14, 13, 12, 11, 10, 9, 8, 7, 6, 5], comments: {}, requests: 0, times: [], fail: null, delay: 0, garbage: false, every: 60, embed: false };
  popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/src/popup/popup.html`);
  await set({ refreshSeconds: 10, refreshMaxSkip: 0 });
  page = await context.newPage();
});

test.afterEach(async () => {
  await popup.evaluate(() => chrome.storage.sync.clear());
  await page.close();
  await popup.close();
});

const indicator = () => page.locator('.b64d-refresh');
const items = () => page.locator('#items > div').evaluateAll((els) => els.map((el) => el.dataset.id));
const set = (values) => popup.evaluate((v) => chrome.storage.sync.set(v), values);

async function open(url = LIST_URL) {
  await page.goto(url);
  await expect(page.locator('html')).toHaveAttribute('data-b64d', 'on');
}

/** 첫 새로고침이 끝나 확장이 목록 요청을 알게 될 때까지 기다린다. */
async function settle() {
  await expect.poll(() => page.evaluate(() => window.routed ?? 0)).toBe(1);
  const before = server.requests;
  await expect.poll(() => server.requests).toBeGreaterThan(before + 1);
}

/** 서버에 새 글을 올린다. */
function post(...numbers) {
  server.posts = [...numbers, ...server.posts].slice(0, 10);
}

/** 콘텐츠 스크립트의 실행 환경에서 코드를 실행하고 그 값을 받는 함수를 돌려준다. */
async function contentWorld() {
  const cdp = await context.newCDPSession(page);
  const worlds = [];
  cdp.on('Runtime.executionContextCreated', ({ context: world }) => worlds.push(world));
  await cdp.send('Runtime.enable');
  return async (expression) => {
    const uniqueContextId = worlds.filter((w) => w.origin === `chrome-extension://${extensionId}`).at(-1).uniqueId;
    const { result, exceptionDetails } = await cdp.send('Runtime.evaluate', { uniqueContextId, expression, returnByValue: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
}

/**
 * 다른 탭을 보는 것처럼 만드는 함수를 돌려준다. 페이지를 열기 전에 부른다.
 * Playwright에서는 모든 탭이 늘 보이는 상태라, 콘텐츠 스크립트의 실행 환경에서 document.hidden만 바꾼다.
 */
async function hideable() {
  const run = await contentWorld();
  return (hidden) =>
    run(`Object.defineProperty(document, 'hidden', { configurable: true, value: ${hidden} }); document.dispatchEvent(new Event('visibilitychange'));`);
}

/** 펼쳐지고 있는 행의 수. 높이가 바뀌지 않는 경계선의 애니메이션은 세지 않는다. */
const unfolding = () =>
  page.evaluate(() => document.getAnimations().filter((a) => a.effect.getKeyframes().some((frame) => 'height' in frame)).length);

/** 펼치기를 바로 끝낸다. 애니메이션은 화면이 그려져야 시작하므로, 기다리면 화면이 멈췄을 때 끝나지 않는다. */
const finishUnfolding = () =>
  page.evaluate(() => {
    for (const a of document.getAnimations()) if (a.effect.getKeyframes().some((frame) => 'height' in frame)) a.finish();
  });

/** 경계선이 있는 행의 글과 선의 위치 */
const line = () => page.locator(LINE).evaluateAll((els) => els.map((el) => [el.dataset.id, el.dataset.b64dNewLine]));

test('새 글이 자동으로 경계선 위에 펼쳐지며 나타나고, 원래 있던 행은 그대로 남는다', async () => {
  await open();
  await settle();
  await expect(page.locator(LINE)).toHaveCount(0);
  await page.evaluate(() => {
    window.first = document.querySelector('#items > div');
  });
  // 확장이 펼치기 시작한 글을 적어 둔다. 프레임마다 애니메이션을 찾아보면, CI에서 화면이 한동안 그려지지 않을 때 놓친다.
  const run = await contentWorld();
  await run(`{
    globalThis.unfolded = [];
    const { animate } = Element.prototype;
    Element.prototype.animate = function (frames, options) {
      if (Array.isArray(frames) && frames.some((frame) => 'height' in frame)) unfolded.push(this.dataset.id);
      return animate.call(this, frames, options);
    };
  }`);

  post(16, 15);
  await expect.poll(items).toEqual([16, 15, 14, 13, 12, 11, 10, 9, 8, 7].map(id));
  expect(await line()).toEqual([[id(14), 'above']]);
  await expect(page.locator(LINE)).toHaveCSS('box-shadow', /rgb\(239, 68, 68\)/);
  expect(await page.evaluate(() => window.first === document.querySelectorAll('#items > div')[2])).toBe(true);
  // 새 글만 펼쳐지고, 끝나면 아무 흔적도 남지 않는다
  expect((await run('unfolded')).sort()).toEqual([16, 15].map(id).sort());
  await finishUnfolding();
  expect(await unfolding()).toBe(0);
  const heights = await page.locator('#items > div').evaluateAll((els) => els.map((el) => el.offsetHeight));
  expect(new Set(heights).size).toBe(1);
  // 공지는 새 글이 아니다
  await expect(page.locator(`#notices ${LINE}`)).toHaveCount(0);

  // 또 올라오면 경계선이 그 전까지의 글 위로 옮겨 간다
  post(17);
  await expect.poll(line).toEqual([[id(16), 'above']]);
});

test('새 글이 없으면 확인만 하고 페이지는 다시 그리지 않는다', async () => {
  await open();
  await settle();
  const before = await page.evaluate(() => [window.renders, window.routed]);
  const requests = server.requests;
  await expect.poll(() => server.requests).toBeGreaterThan(requests + 2);
  expect(await page.evaluate(() => [window.renders, window.routed])).toEqual(before);

  // 글이 지워져 다음 페이지의 글이 아래에 올라와도 새 글이 아니다
  server.posts = [14, 12, 11, 10, 9, 8, 7, 6, 5, 4];
  await page.waitForTimeout(SOME_ROUNDS_MS);
  await page.locator('#page-1').click();
  await expect.poll(items).toEqual(server.posts.map(id));
  await expect(page.locator(LINE)).toHaveCount(0);
});

/** 새 글이 없어도 목록을 다시 받을 때까지의 시간(1분). 줄인 시간으로 2.4초 */
const MAX_SKIP_MS = SECOND_MS * 60;
const routedAt = () => page.evaluate(() => window.routedAt ?? []);

test('새 글이 없어도 고른 시간이 지나면 목록을 다시 받아 댓글 수와 지워진 글을 반영한다', async () => {
  await set({ refreshMaxSkip: 60 });
  await open();
  await settle();
  await page.evaluate(() => {
    window.first = document.querySelector('#items > div');
  });
  server.comments = { 14: 3 };
  server.posts = [14, 13, 11, 10, 9, 8, 7, 6, 5, 4];
  await expect.poll(items).toEqual(server.posts.map(id));
  await expect(page.locator('#items .comments').first()).toHaveText('[3]');
  const [first, second] = await routedAt();
  expect(second - first).toBeGreaterThanOrEqual(MAX_SKIP_MS - 50);
  // 있던 행은 그대로이고, 새 글이 아니므로 경계선도 없다
  expect(await page.evaluate(() => window.first === document.querySelector('#items > div'))).toBe(true);
  await expect(page.locator(LINE)).toHaveCount(0);
  // 한 번으로 끝나지 않는다
  await expect.poll(async () => (await routedAt()).length).toBeGreaterThan(2);
});

test('새 글로 목록을 다시 받았으면 그때부터 다시 센다', async () => {
  const wait = MAX_SKIP_MS * 2; // 1분이면 준비하는 사이에 지나가 버린다
  await set({ refreshMaxSkip: 120 });
  await open();
  await settle();
  await page.waitForTimeout(INTERVAL_MS);
  post(15);
  await expect.poll(line).toEqual([[id(14), 'above']]);
  await expect.poll(async () => (await routedAt()).length, { timeout: wait * 2 }).toBe(3);
  const [first, second, third] = await routedAt();
  expect(second - first).toBeLessThan(wait);
  expect(third - second).toBeGreaterThanOrEqual(wait - 50);
  // 경계선은 새 글이 없는 갱신으로 지워지거나 옮겨지지 않는다
  expect(await line()).toEqual([[id(14), 'above']]);
});

test('새 글이 없어도 갱신할 때가 되었어도, 코네가 답하지 못하면 보던 목록을 남긴다', async () => {
  await set({ refreshMaxSkip: 60 });
  await open();
  await settle();
  server.fail = 'error';
  await page.waitForTimeout(MAX_SKIP_MS * 1.5);
  expect(await routedAt()).toHaveLength(1);
  await expect(page.locator('#items > div')).toHaveCount(10);
  server.fail = null;
  await expect.poll(async () => (await routedAt()).length, { timeout: 15_000 }).toBeGreaterThan(1);
  await expect(page.locator('#items > div')).toHaveCount(10);
});

test('새 글이 없어도 갱신할 때가 되었어도, 목록 위에서 마우스를 움직이는 동안은 기다린다', async () => {
  await set({ refreshMaxSkip: 60 });
  await open();
  await settle();
  const box = await page.locator('#items > div').nth(3).boundingBox();
  const [first] = await routedAt();
  for (let i = 0; Date.now() - first < MAX_SKIP_MS * 1.5; i++) {
    await page.mouse.move(box.x + 20 + (i % 2) * 5, box.y + 10);
    await page.waitForTimeout(20);
  }
  expect(await routedAt()).toHaveLength(1);
  await expect.poll(async () => (await routedAt()).length).toBe(2);
});

test('새 글이 없어도 갱신할 때가 되었어도, 닉네임 메뉴가 열려 있는 동안은 기다린다', async () => {
  await set({ refreshMaxSkip: 60 });
  await open();
  await settle();
  await page.locator(`[data-id="${id(13)}"] .align-middle`).click({ button: 'right' });
  await expect(page.locator('.b64d-menu')).toBeVisible();
  await page.mouse.move(5, 5); // 목록 위의 마우스 때문에 기다리는 것과 구분한다
  await page.waitForTimeout(MAX_SKIP_MS * 1.5);
  expect(await routedAt()).toHaveLength(1);
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await routedAt()).length).toBe(2);
});

test('팝업에서 새 글이 없어도 갱신하는 시간을 고르고 끌 수 있다', async () => {
  await popup.evaluate(() => chrome.storage.sync.remove('refreshMaxSkip'));
  await popup.bringToFront();
  await popup.reload();
  await popup.locator('#tab-general').click();
  const skip = (name) => popup.locator('#refresh-max-skip label', { hasText: new RegExp(`^${name}$`) });
  await expect(skip('1분').locator('input')).toBeChecked(); // 기본값
  await skip('끔').click();
  await expect.poll(() => popup.evaluate(() => chrome.storage.sync.get('refreshMaxSkip'))).toEqual({ refreshMaxSkip: 0 });
  await open();
  await settle();
  await page.waitForTimeout(MAX_SKIP_MS * 1.3);
  expect(await routedAt()).toHaveLength(1);

  // 이미 지난 시간을 고르면 다음 확인 때 바로 다시 받는다
  await popup.bringToFront();
  await skip('1분').click();
  await expect.poll(async () => (await routedAt()).length, { timeout: INTERVAL_MS * 4 }).toBe(2);

  await popup.locator('#refresh-seconds label', { hasText: '끔' }).click();
  await expect(skip('1분').locator('input')).toBeDisabled();
});

test('화면에 있던 글이 모두 밀려날 만큼 올라오면 경계선은 마지막 글 아래에 있다', async () => {
  await open();
  await settle();
  post(26, 25, 24, 23, 22, 21, 20, 19, 18, 17);
  await expect.poll(line).toEqual([[id(17), 'below']]);
});

test('아래로 내려 읽는 중이면 새 글이 들어와도 보던 자리가 움직이지 않는다', async () => {
  await open();
  await settle();
  await page.evaluate(() => scrollTo(0, document.querySelectorAll('#items > div')[4].getBoundingClientRect().top + scrollY));
  const top = (n) => page.locator(`[data-id="${id(n)}"]`).evaluate((el) => Math.round(el.getBoundingClientRect().top));
  const before = await top(9);
  post(17, 16, 15);
  await expect.poll(line).toEqual([[id(14), 'above']]);
  await expect.poll(unfolding).toBe(0);
  expect(Math.abs((await top(9)) - before)).toBeLessThanOrEqual(1);
});

test('움직임 줄이기를 켠 사용자에게는 펼치지 않고 바로 보인다', async () => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open();
  await settle();
  post(15);
  await expect.poll(line).toEqual([[id(14), 'above']]);
  expect(await unfolding()).toBe(0);
});

test('팝업에서 끄고 켤 수 있고, 표시만 끄면 새로고침은 계속된다', async () => {
  await open();
  await expect(indicator()).toBeVisible();
  const box = await indicator().boundingBox();
  const size = page.viewportSize();
  expect(box.x).toBeLessThan(40);
  expect(box.y + box.height).toBeGreaterThan(size.height - 40);
  await expect(indicator().locator('svg')).toHaveCSS('animation-iteration-count', 'infinite');
  await settle();

  await popup.bringToFront();
  await popup.locator('#tab-general').click();
  const interval = (name) => popup.locator('#refresh-seconds label', { hasText: name });
  const show = popup.locator('input[data-key="refreshIndicator"]');
  await expect(interval('10초').locator('input')).toBeChecked();
  await expect(show).toBeChecked();
  await show.click();
  await expect(indicator()).toHaveCount(0);
  post(15);
  await expect.poll(line).toEqual([[id(14), 'above']]);

  await show.click();
  await expect(indicator()).toHaveCount(1);
  await interval('끔').click();
  await expect(show).toBeDisabled();
  await expect(indicator()).toHaveCount(0);
  await expect(page.locator(LINE)).toHaveCount(0);
  await page.waitForTimeout(INTERVAL_MS);
  const requests = server.requests;
  post(16);
  await page.waitForTimeout(SOME_ROUNDS_MS);
  expect(server.requests).toBe(requests);

  await interval('10초').click();
  await expect(show).toBeEnabled();
  await expect.poll(items).toContain(id(16));
});

test('왼쪽 메뉴를 펼치면 표시가 맨 아래의 링크를 가리지 않는다', async () => {
  await open();
  // 코네의 메뉴: 1280px부터 보이고, 버튼으로 펴면 data-open, 커서를 올려 펴면 data-hover가 true다(2026-12-31 확인)
  await page.evaluate(() => {
    const main = document.createElement('main');
    main.id = 'main';
    main.innerHTML = `<style>
      #main aside { position: fixed; left: 0; top: 0; bottom: 0; width: 2rem; }
      #main aside:is([data-open=true], [data-hover=true]) { width: 16rem; }
      #main footer { position: absolute; left: 24px; bottom: 12px; width: 206px; height: 32px; }
      @media (max-width: 1279px) { #main aside { display: none; } }
    </style><aside data-open="false" data-hover="false"><footer>개인정보 처리방침 이용약관 사이트 규칙</footer></aside>`;
    document.body.append(main);
  });
  await page.setViewportSize({ width: 1400, height: 800 });
  const folded = await indicator().boundingBox();
  expect([folded.x, 32 - (folded.x + folded.width)]).toEqual([6, 6]); // 접힌 메뉴의 가운데
  for (const name of ['open', 'hover']) {
    await page.locator('#main aside').evaluate((el, n) => { el.dataset[n] = 'true'; }, name);
    const [icon, footer] = [await indicator().boundingBox(), await page.locator('#main footer').boundingBox()];
    expect(icon.y + icon.height <= footer.y || icon.x >= footer.x + footer.width, name).toBe(true);
    expect(icon.x + icon.width).toBeLessThanOrEqual(256);
    await page.locator('#main aside').evaluate((el, n) => { el.dataset[n] = 'false'; }, name);
    expect(await indicator().boundingBox()).toEqual(folded);
  }
  // 좁은 화면에는 메뉴가 없으므로 펴 두었어도 옮기지 않는다
  await page.locator('#main aside').evaluate((el) => { el.dataset.open = 'true'; });
  await page.setViewportSize({ width: 1000, height: 800 });
  expect(await indicator().boundingBox()).toEqual({ ...folded, x: 12 });
});

test('팝업에서 고른 주기로 확인하고, 바꾸면 기다리던 확인에도 바로 적용된다', async () => {
  await open();
  await settle();
  await popup.bringToFront();
  await popup.reload();
  await popup.locator('#tab-general').click();
  const interval = (name) => popup.locator('#refresh-seconds label', { hasText: name });
  await expect(interval('10초').locator('input')).toBeChecked();

  await interval('5분').click(); // 줄인 시간으로 12초
  await expect.poll(() => popup.evaluate(() => chrome.storage.sync.get('refreshSeconds'))).toEqual({ refreshSeconds: 300 });
  await page.waitForTimeout(INTERVAL_MS);
  const requests = server.requests;
  post(15);
  await page.waitForTimeout(SOME_ROUNDS_MS);
  expect(server.requests).toBe(requests);

  await interval('5초').click();
  await expect.poll(line, { timeout: 3000 }).toEqual([[id(14), 'above']]);
  const from = server.requests;
  await page.waitForTimeout(INTERVAL_MS * 5);
  expect(server.requests - from).toBeGreaterThan(5); // 10초라면 많아야 5번

  await popup.reload();
  await expect(interval('5초').locator('input')).toBeChecked();
  await popup.locator('#tab-general').click();
  await interval('끔').click();
  // 꺼도 고른 주기는 남긴다
  await expect.poll(() => popup.evaluate(() => chrome.storage.sync.get(['autoRefresh', 'refreshSeconds']))).toEqual({ autoRefresh: false, refreshSeconds: 5 });
});

test('자동 주기: 처음 연 화면부터 글이 드문 게시판은 뜸하게, 잦은 게시판은 자주 확인한다', async () => {
  await set({ refreshSeconds: 'auto' });
  server.embed = true;
  server.every = 3600; // 3분마다
  await open();
  await page.waitForTimeout(SECOND_MS * 60);
  expect(server.requests).toBe(0);

  server.every = 5; // 10초마다
  await open();
  await expect.poll(() => server.requests, { timeout: SECOND_MS * 60 }).toBeGreaterThan(2);
});

test('자동 주기: 올린 시각을 모르면 30초마다 확인하고, 알게 되면 바로 맞춘다', async () => {
  await set({ refreshSeconds: 'auto' });
  server.every = 5;
  await open();
  const opened = Date.now();
  await expect.poll(() => server.requests).toBeGreaterThan(4);
  const [first, ...rest] = server.times;
  expect(first - opened).toBeGreaterThan(SECOND_MS * 20);
  // 첫 확인은 라우터에 맡기므로 응답이 목록을 그린 뒤부터 센다
  const gaps = rest.map((t, i) => t - server.times[i]);
  for (const gap of gaps) expect(gap).toBeLessThan(SECOND_MS * 25);

  // 게시판이 조용해지면 간격이 늘어난다
  server.every = 3600;
  const before = server.requests;
  await expect.poll(() => server.requests).toBeGreaterThan(before);
  const quiet = server.requests;
  await page.waitForTimeout(SECOND_MS * 60);
  expect(server.requests).toBe(quiet);
});

test('자동 주기: 조용하던 게시판에 글이 몰리면 새 글이 보이는 때부터 자주 확인한다', async () => {
  await set({ refreshSeconds: 'auto' });
  server.embed = true;
  server.every = 3600;
  await open();
  server.every = 5;
  post(24, 23, 22, 21, 20, 19, 18, 17, 16, 15);
  await page.locator('#page-1').click(); // 사용자가 직접 목록을 다시 받는다
  await expect.poll(async () => (await items())[0]).toBe(id(24));
  const from = server.requests;
  await expect.poll(() => server.requests, { timeout: SECOND_MS * 60 }).toBeGreaterThan(from + 2);
});

test('자동 주기: 마우스가 멈추기를 기다리는 동안 다른 목록을 미리 받아도 새 글을 미루지 않는다', async () => {
  await set({ refreshSeconds: 'auto' });
  server.embed = true;
  server.every = 200; // 100초마다 = 4초
  await open();
  await expect.poll(() => server.requests, { timeout: 8000 }).toBe(1); // 첫 확인은 라우터에 맡긴다
  post(15);
  server.delay = 200;
  await expect.poll(() => server.requests, { timeout: 8000, intervals: [20] }).toBe(2);
  // 답을 기다리는 동안부터 답이 온 뒤까지 목록 위에서 마우스를 움직인다
  const row = await page.locator('#items > div').nth(3).boundingBox();
  for (let i = 0; i < 20; i++) {
    await page.mouse.move(row.x + 20 + i, row.y + 10);
    await page.waitForTimeout(20);
  }
  await page.evaluate((detail) => document.dispatchEvent(new CustomEvent('b64d-list-data', { detail })), `0 ${encode([2, 1]).toString('base64')}`);
  await expect.poll(line, { timeout: 1500 }).toEqual([[id(14), 'above']]);
});

test('자동 주기가 기본값이고, 이미 고른 주기는 그대로 둔다', async () => {
  await popup.locator('#tab-general').click();
  const picked = popup.locator('input[name="refresh"]:checked');
  await expect(picked).toHaveValue('10');
  await popup.evaluate(() => chrome.storage.sync.remove('refreshSeconds'));
  await expect(picked).toHaveValue('auto');
  await popup.locator('#refresh-seconds label', { hasText: '1분' }).click();
  await expect.poll(() => popup.evaluate(() => chrome.storage.sync.get('refreshSeconds'))).toEqual({ refreshSeconds: 60 });
  await popup.locator('#refresh-seconds label', { hasText: '자동' }).click();
  await expect.poll(() => popup.evaluate(() => chrome.storage.sync.get('refreshSeconds'))).toEqual({ refreshSeconds: 'auto' });
});

test('자동 디코딩을 꺼도 새로고침은 동작한다', async () => {
  await set({ enabled: false });
  await page.goto(LIST_URL);
  await settle();
  post(15);
  await expect.poll(line).toEqual([[id(14), 'above']]);
});

test('첫 페이지의 글 목록에서만 돌고, 다른 화면에 다녀오면 경계선이 사라진다', async () => {
  await open();
  await settle();
  post(15);
  await expect.poll(line).toEqual([[id(14), 'above']]);

  for (const link of ['#page-2', '#post']) {
    await page.locator(link).click();
    await expect(indicator()).toHaveCount(0);
    await page.waitForTimeout(INTERVAL_MS);
    const requests = server.requests;
    await page.waitForTimeout(SOME_ROUNDS_MS);
    expect(server.requests, link).toBe(requests);
  }
  await expect(page.locator(LINE)).toHaveCount(0);

  const renders = await page.evaluate(() => window.renders);
  await page.locator('#page-1').click();
  await expect(indicator()).toBeVisible();
  // 돌아오면서 받는 목록에 새 글이 섞이지 않게, 다 그린 뒤에 올린다
  await expect.poll(() => page.evaluate(() => window.renders)).toBeGreaterThan(renders);
  await expect(page.locator(LINE)).toHaveCount(0);
  post(16);
  await expect.poll(line).toEqual([[id(15), 'above']]);
});

test('확인에 실패해도 보던 목록은 남고, 표시가 멈췄다가 다시 이어진다', async () => {
  await open();
  await settle();
  for (const fail of ['offline', 'error']) {
    server.fail = fail;
    await expect(indicator()).toHaveClass(/is-failing/);
    await expect(page.locator('#items > div')).toHaveCount(10);
    server.fail = null;
    await expect(indicator()).not.toHaveClass(/is-failing/, { timeout: 10_000 });
  }
  post(15);
  await expect.poll(line).toEqual([[id(14), 'above']]);
});

test('다른 탭을 보는 동안에는 쉬고, 돌아오면 그사이의 새 글을 바로 보여 준다', async () => {
  const setHidden = await hideable();
  await open();
  await settle();
  await setHidden(true);
  await expect(indicator()).toHaveCount(0);
  await page.waitForTimeout(INTERVAL_MS);
  const requests = server.requests;
  post(16, 15);
  await page.waitForTimeout(SOME_ROUNDS_MS);
  expect(server.requests).toBe(requests);

  await setHidden(false);
  await expect.poll(line).toEqual([[id(14), 'above']]);
});

test('경계선은 30초 동안 보이다가 사라지고, 다른 탭을 보는 동안은 시간을 세지 않는다', async () => {
  const setHidden = await hideable();
  await open();
  await settle();
  post(15);
  await expect.poll(line).toEqual([[id(14), 'above']]);

  /** 경계선의 애니메이션. time을 주면 그 시각(ms)으로 옮긴다. */
  const fade = (time) =>
    page.locator(LINE).evaluate(async (el, t) => {
      const animation = el.getAnimations().find((a) => a.effect.getTiming().delay === 30_000);
      if (t !== undefined) animation.currentTime = t;
      await animation.ready; // 멈추라고 한 뒤에도 실제로 멈출 때까지 한 프레임쯤 더 간다
      return { state: animation.playState, time: animation.currentTime };
    }, time);

  // 사라질 때는 제자리에서 색만 흐려진다
  const shadow = await page.locator(LINE).evaluate((el) => {
    const animation = el.getAnimations().find((a) => a.effect.getTiming().delay === 30_000);
    animation.pause();
    animation.currentTime = 30_400;
    const { boxShadow } = getComputedStyle(el);
    animation.currentTime = 0;
    animation.play();
    return boxShadow;
  });
  expect(shadow).toMatch(/^rgba\(239, 68, 68, 0\.\d+\) 0px -2px 0px 0px$/);

  await fade(28_000);
  await setHidden(true);
  await expect.poll(async () => (await fade()).state).toBe('paused');
  const { time } = await fade();
  expect(time).toBeLessThan(30_000);
  await page.waitForTimeout(1500);
  expect((await fade()).time).toBe(time);
  await expect(page.locator(LINE)).toHaveCSS('box-shadow', /239, 68, 68/);

  await setHidden(false);
  await expect(page.locator(LINE)).toHaveCount(0);
  await expect(page.locator(`[data-id="${id(14)}"]`)).toHaveCSS('box-shadow', 'none');

  // 사라진 뒤에도 다음 새 글에는 다시 생기고, 옮겨 갈 때마다 처음부터 센다
  post(16);
  await expect.poll(line).toEqual([[id(15), 'above']]);
  await fade(28_000);
  post(17);
  await expect.poll(line).toEqual([[id(16), 'above']]);
  expect((await fade()).time).toBeLessThan(10_000);
});

test('인터넷이 끊긴 채 첫 새로고침 때가 되어도 목록이 남고, 이어지면 다시 돈다', async () => {
  await open();
  const cdp = await context.newCDPSession(page);
  const offline = (yes) => cdp.send('Network.emulateNetworkConditions', { offline: yes, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await cdp.send('Network.enable');
  await offline(true);
  await expect(indicator()).toHaveClass(/is-failing/);
  await expect(page.locator('#items > div')).toHaveCount(10);
  post(15);
  await offline(false);
  await expect.poll(line).toEqual([[id(14), 'above']]);
});

test('페이지가 목록을 다시 받다가 실패해 오류 화면이 되면 자동으로 되돌린다', async () => {
  server.fail = 'error';
  await open();
  await expect(page.locator('#error')).toBeVisible();
  post(15);
  server.fail = null;
  await expect.poll(line, { timeout: 10_000 }).toEqual([[id(14), 'above']]);
});

test('오류 화면이 오래 이어졌어도 목록이 돌아오면 바로 원래 주기로 돈다', async () => {
  await open();
  await settle();
  server.fail = 'error';
  await page.evaluate(() => { document.getElementById('app').innerHTML = '<p id="error">게시글 목록을 불러오지 못했습니다</p>'; });
  await page.waitForTimeout(INTERVAL_MS * 8); // 간격이 두 배씩 늘어난다
  server.fail = null;
  server.delay = INTERVAL_MS * 2;
  const count = server.times.length;
  await expect(page.locator('#items > div')).toHaveCount(10, { timeout: 10_000 });
  await expect(indicator()).not.toHaveClass(/is-failing/, { timeout: 500 });
  // 방금 받은 목록이므로 한 주기를 쉬고 묻는다
  await expect.poll(() => server.times.length).toBeGreaterThan(count + 1);
  expect(server.times[count + 1] - server.times[count]).toBeGreaterThan(server.delay + INTERVAL_MS / 2);
  server.delay = 0;
  post(15);
  await expect.poll(line, { timeout: INTERVAL_MS * 5 }).toEqual([[id(14), 'above']]);
});

test('목록의 응답을 읽지 못하면 주기마다 페이지를 다시 그리지 않고 간격을 늘린다', async () => {
  server.garbage = true;
  await open();
  await expect(indicator()).toHaveClass(/is-failing/);
  await page.waitForTimeout(INTERVAL_MS * 10);
  expect(await page.evaluate(() => window.routed)).toBeLessThan(6);
  await expect(page.locator('#items > div')).toHaveCount(10);
  server.garbage = false;
  await expect(indicator()).not.toHaveClass(/is-failing/, { timeout: 15_000 });
});

test('잘 읽던 응답을 읽지 못하게 되면 실패로 보고 간격을 늘린다', async () => {
  await open();
  await settle();
  await expect(indicator()).not.toHaveClass(/is-failing/);
  server.garbage = true;
  await expect(indicator()).toHaveClass(/is-failing/);
  const before = server.requests;
  await page.waitForTimeout(INTERVAL_MS * 10);
  expect(server.requests - before).toBeLessThan(6);
  server.garbage = false;
  await expect(indicator()).not.toHaveClass(/is-failing/, { timeout: 15_000 });
});

test('답이 주기보다 늦게 와도 받은 뒤에 한 주기를 쉰다', async () => {
  await open();
  await settle();
  await set({ refreshSeconds: 5 });
  server.delay = SECOND_MS * 8;
  await page.waitForTimeout(server.delay);
  const from = server.times.length;
  await expect.poll(() => server.times.length).toBeGreaterThan(from + 4);
  const gaps = server.times.slice(from + 1).map((t, i) => t - server.times[from + i]);
  expect(Math.min(...gaps)).toBeGreaterThan(server.delay + SECOND_MS * 4);
});

test('같은 글이 남는 다른 목록으로 옮겨도 경계선은 남지 않는다', async () => {
  await open();
  await settle();
  post(15);
  await expect.poll(line).toEqual([[id(14), 'above']]);
  await set({ refreshSeconds: 300 }); // 다음 확인에서 지워지는 것이 아님을 본다
  await page.evaluate(() => {
    history.pushState({}, '', '?category=1');
    for (const el of [...document.querySelectorAll('#items > div')].slice(5)) el.remove();
  });
  await expect(page.locator(LINE)).toHaveCount(0, { timeout: 2000 });
});

test('글을 읽고 돌아온 직후에 앞 화면의 목록을 기준으로 삼지 않는다', async () => {
  await open();
  await settle();
  await page.locator('#post').click();
  await expect(indicator()).toHaveCount(0);
  await page.waitForTimeout(INTERVAL_MS * 2);
  post(16, 15);
  server.delay = INTERVAL_MS / 2; // 주소가 먼저 바뀌고 목록은 조금 뒤에 바뀐다
  await page.locator('#page-1').click();
  await expect.poll(items).toContain(id(16));
  await expect(page.locator(LINE)).toHaveCount(0);
});

test('페이지의 다른 목록 요청이 여러 번 끊겨도 계속 확인한다', async () => {
  await open();
  await settle();
  await page.evaluate(async (url) => {
    for (let i = 0; i < 12; i++) await fetch(url, { method: 'QUERY', body: '2', signal: AbortSignal.abort() }).catch(() => {});
  }, LIST_API);
  await page.waitForTimeout(SOME_ROUNDS_MS);
  await expect(indicator()).not.toHaveClass(/is-failing/);
  post(15);
  await expect.poll(line).toEqual([[id(14), 'above']]);
});

test('빈 목록을 받은 적이 있어도 오류 화면에서 되돌아온다', async () => {
  await open();
  await settle();
  await page.evaluate(async (url) => {
    await (await fetch(url, { method: 'QUERY', body: 'empty' })).arrayBuffer();
    document.getElementById('app').innerHTML = '<p id="error">게시글 목록을 불러오지 못했습니다</p>';
  }, LIST_API);
  await expect(page.locator('#items > div')).toHaveCount(10);
});

test('앞서 그만둔 확인의 늦은 답을 지금 확인의 답으로 받지 않는다', async () => {
  await open();
  await settle();
  server.delay = INTERVAL_MS;
  const failed = await page.evaluate(async (ms) => {
    let seen = false;
    for (const end = Date.now() + ms; Date.now() < end; await new Promise((resolve) => setTimeout(resolve, 20))) {
      for (const key of [1, 2, 3]) document.dispatchEvent(new CustomEvent('b64d-list-answer', { detail: `${key} ` }));
      seen ||= document.querySelector('.b64d-refresh.is-failing') !== null;
    }
    return seen;
  }, SOME_ROUNDS_MS);
  expect(failed).toBe(false);
});

/** 글 n 위에서 ms 동안 마우스를 계속 움직인다. */
async function wander(n, ms) {
  const box = await page.locator(`[data-id="${id(n)}"]`).boundingBox();
  for (let i = 0, end = Date.now() + ms; Date.now() < end; i++) {
    await page.mouse.move(box.x + 20 + (i % 10), box.y + box.height / 2);
    await page.waitForTimeout(20);
  }
}

test('목록 위에서 마우스를 움직이는 동안은 목록을 밀지 않고, 멈추면 바로 보여 준다', async () => {
  await open();
  await settle();
  const pointed = wander(13, SOME_ROUNDS_MS * 2);
  post(15);
  await pointed;
  expect(await items()).not.toContain(id(15));
  await expect.poll(line, { timeout: INTERVAL_MS * 3 }).toEqual([[id(14), 'above']]);
});

test('갤러리 보기에서 맨 위의 글이 흔적 없이 숨긴 글이어도, 마우스를 움직이는 동안 목록을 밀지 않는다', async () => {
  await set({ blockNoTrace: true, 'block:fake_14': { nick: '가짜14', at: 1 } });
  await open(`${LIST_URL}?gallery`);
  await expect(page.locator(`[data-id="${id(14)}"]`)).toBeHidden();
  await settle();
  const pointed = wander(12, SOME_ROUNDS_MS);
  post(16);
  await pointed;
  await expect(page.locator(`[data-id="${id(16)}"]`)).toHaveCount(0);
  await expect.poll(line, { timeout: INTERVAL_MS * 3 }).toEqual([[id(13), 'above']]);
});

test('목록 밖에서 움직이거나 아래로 내려 읽는 중이면 기다리지 않는다', async () => {
  await open();
  await settle();
  post(15);
  const outside = (async () => {
    for (let i = 0; i < 60; i++) {
      await page.mouse.move(2 + (i % 2), 2);
      await page.waitForTimeout(20);
    }
  })();
  await expect.poll(line, { timeout: INTERVAL_MS * 3 }).toEqual([[id(14), 'above']]);
  await outside;

  // 맨 위의 글이 화면 밖에 있으면 브라우저가 보던 자리를 지킨다
  await page.evaluate(() => scrollTo(0, document.querySelectorAll('#items > div')[4].getBoundingClientRect().top + scrollY));
  const pointed = wander(9, SOME_ROUNDS_MS * 2);
  post(16);
  await expect.poll(line, { timeout: INTERVAL_MS * 4 }).toEqual([[id(15), 'above']]);
  await pointed;
});

test('닉네임 메뉴가 열려 있는 동안은 기다린다', async () => {
  await open();
  await settle();
  await page.locator(`[data-id="${id(13)}"] .align-middle`).click({ button: 'right' });
  await expect(page.locator('.b64d-menu')).toBeVisible();
  post(15);
  await page.waitForTimeout(SOME_ROUNDS_MS);
  await expect(page.locator('.b64d-menu')).toBeVisible();
  expect(await items()).not.toContain(id(15));
  await page.keyboard.press('Escape');
  await expect.poll(line).toEqual([[id(14), 'above']]);
});

test('흔적 없이 숨긴 사용자의 글만 새로 올라오면 경계선을 만들지 않는다', async () => {
  await set({ blockNoTrace: true, 'block:fake_16': { nick: '가짜16', at: 1 } });
  await open();
  await settle();
  post(16);
  await expect.poll(items).toContain(id(16));
  await expect(page.locator(LINE)).toHaveCount(0);
  post(18, 17);
  await expect.poll(line).toEqual([[id(14), 'above']]);
});

test('페이지가 링크를 처리하지 않으면 전체를 새로 열지 않고 그만둔다', async () => {
  await open(`${LIST_URL}?no-router`);
  const started = await page.evaluate(() => window.started);
  await expect(indicator()).toHaveCount(0); // 첫 시도 뒤에 멈춘다
  await page.waitForTimeout(SOME_ROUNDS_MS);
  expect(await page.evaluate(() => window.started)).toBe(started);
});
