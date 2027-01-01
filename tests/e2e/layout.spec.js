// 화면 너비 E2E: 넓게 보기와 서브 정보 숨기기가 코네의 너비 제한과 우측 칸에 적용되는지 확인한다.
// 외부 사이트에는 접속하지 않는다. 페이지는 2026-12-31에 확인한 코네의 구조를 본뜬 것이다.
'use strict';

const path = require('node:path');
const { test, expect, chromium } = require('@playwright/test');

const ROOT = path.resolve(__dirname, '..', '..');
const LIST_URL = 'https://kone.gg/s/e2e';
/** 글 작성 화면. 서브의 모든 화면이 같은 틀을 쓰고, 글 목록 자리에 편집기가 들어간다(2027-01-01 확인). */
const WRITE_URL = `${LIST_URL}/write/1`;
const POST_URL = `${LIST_URL}/post`;

/** 게시물 본문. 너비 제한은 코네의 규칙 그대로이고, svelte 클래스는 배포할 때 바뀌므로 다른 이름을 쓴다(2027-01-01 확인). */
const POST = `<style>
  .article-prose.svelte-e2e .tiptap>:not(.image-view-wrapper,.link-preview,.tableWrapper,[data-layout],details),
  .article-prose.svelte-e2e .tiptap>details>summary,
  .article-prose.svelte-e2e .tiptap>details>[data-type=detailsContent]>:not(.image-view-wrapper,.link-preview,.tableWrapper,[data-layout]) { max-width: 40rem; }
  .article-prose.svelte-e2e .tiptap>[style*="text-align: center"] { margin-inline: auto; } .article-prose.svelte-e2e .tiptap>[style*="text-align: right"] { margin-inline-start: auto; }
  img { max-width: 100%; } .tiptap ul { margin: 8px; } .tiptap table { width: 100%; } .tiptap img { display: block; } .tiptap .image-view-wrapper, .tiptap .link-preview, .tiptap [data-layout] { display: flex; }
</style><div id="post-article"><div class="article-prose svelte-e2e"><div class="tiptap" id="doc">
  <p id="p">본문 문단</p>
  <h2 id="h">제목</h2>
  <p id="center" style="text-align: center">가운데</p>
  <p id="right" style="text-align: right">오른쪽</p>
  <ul id="ul"><li><p>목록</p></li></ul>
  <details open><summary id="summary">접기 제목</summary><div data-type="detailsContent">
    <p id="inner">접기 안의 문단</p>
    <div class="image-view-wrapper" id="inner-image"><img id="inner-img" width="900" height="20" alt=""></div>
    <div class="youtube-wrapper" id="inner-video"></div>
  </div></details>
  <div class="image-view-wrapper" id="image"><img id="img" width="900" height="20" alt=""></div>
  <div class="link-preview" id="preview">링크 미리보기</div>
  <div class="tableWrapper" id="table-box"><table id="table"><tbody><tr><td>표</td></tr></tbody></table></div>
  <div data-layout="true" id="columns">나란히 놓기</div>
  <div class="youtube-wrapper" id="video"><div style="width: 100%; max-width: 100%; aspect-ratio: 16 / 9"></div></div>
  <div class="sticker-block" id="sticker" style="width: 3000px; max-width: 100%">큰 스티커</div>
  <div class="sticker-block" id="small-sticker" style="width: 120px; max-width: 100%">스티커</div>
</div></div></div>`;

/** hydrated: 하이드레이션 신호를 넣을지. 넣지 않으면 content.js가 시작하기 전의 화면이다. */
const html = (hydrated) => `<!doctype html><html lang="ko" class="dark"><head><meta charset="utf-8"><style>
  * { box-sizing: border-box; } body { margin: 0; background: #0b0b0c; color: #e4e4e7; font: 15px/1.6 system-ui, sans-serif; }
  .flex { display: flex; } .flex-col { flex-direction: column; } .hidden { display: none; } .mx-auto { margin-inline: auto; } .w-full { width: 100%; } .grow { flex-grow: 1; }
  .min-w-0 { min-width: 0; } .shrink-0 { flex-shrink: 0; } .gap-4 { gap: 16px; } .w-64 { width: 256px; } .max-w-7xl { max-width: 1280px; }
  .max-w-3xl { max-width: 768px; } .sticky { position: sticky; top: 0; } #post-list, #side { background: #27272a; }
  @media (min-width: 1024px) { .lg\\:flex-row { flex-direction: row; } .lg\\:block { display: block; } }
</style></head><body><div style="display: contents"><div id="root" class="group/root w-full">
  <header class="sticky top-0 z-50 border-b"><div id="top" class="relative mx-auto flex h-12 w-full max-w-7xl items-center">코네</div></header>
  <main id="main" class="flex">
    <aside id="menu" class="group/sidebar relative hidden w-64 shrink-0 lg:block">메뉴</aside>
    <div class="w-full min-w-0"><div id="frame" class="mx-auto w-full max-w-7xl"><div class="flex min-w-0 flex-col lg:flex-row"><div class="flex min-w-0 grow flex-col">
      <div class="flex min-w-0 gap-4 lg:pr-6">
        <div class="w-full min-w-0 grow"><div class="mx-auto w-full max-w-none"><div id="post-list" class="relative flex min-w-0 grow flex-col">글 목록</div></div></div>
        <div id="side" class="hidden w-64 shrink-0 lg:block">서브 정보와 규칙</div>
      </div>
      <div id="feed" class="mx-auto w-full max-w-3xl">홈의 글</div>
    </div></div></div></div>
  </main>${hydrated ? '<div id="svelte-announcer"></div>' : ''}
</div></div></body></html>`;

/** @type {import('@playwright/test').BrowserContext} */
let ctx;
/** @type {import('@playwright/test').Page} */
let page;
let popupUrl;
let hydrated = true;

const width = (id) => page.locator(`#${id}`).evaluate((el) => Math.round(el.getBoundingClientRect().width));
const store = (values) => ctx.serviceWorkers()[0].evaluate((v) => chrome.storage.sync.set(v), values);

test.beforeAll(async () => {
  ctx = await chromium.launchPersistentContext('', {
    headless: false,
    viewport: { width: 1900, height: 700 },
    args: [`--disable-extensions-except=${ROOT}`, `--load-extension=${ROOT}`, '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1'],
  });
  await ctx.route((url) => /^(https?|wss?):$/.test(url.protocol), (route) => {
    const url = route.request().url();
    if (![LIST_URL, WRITE_URL, POST_URL].includes(url)) return route.abort('blockedbyclient');
    let body = html(hydrated);
    if (url === WRITE_URL) body = body.replace('id="post-list"', 'id="editor"');
    if (url === POST_URL) body = body.replace('글 목록</div>', `${POST}</div>`);
    return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body });
  });
  const worker = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
  popupUrl = `chrome-extension://${new URL(worker.url()).hostname}/src/popup/popup.html`;
});

test.afterAll(async () => {
  await ctx?.close();
});

test.beforeEach(async () => {
  hydrated = true;
  page = await ctx.newPage();
  await page.goto(LIST_URL);
});

test.afterEach(async () => {
  await ctx.serviceWorkers()[0].evaluate(() => chrome.storage.sync.clear());
  await page.close();
});

test('기본은 코네의 화면 그대로다', async () => {
  await expect(page.locator('html')).toHaveAttribute('data-b64d', 'on'); // 확장이 시작했다
  expect(await width('frame')).toBe(1280);
  expect(await width('top')).toBe(1280);
  await expect(page.locator('#side')).toBeVisible();
});

test('넓게 보기는 위쪽 막대와 본문의 너비 제한만 풀고, 서브 정보 숨기기는 우측 칸만 없앤다', async () => {
  await store({ wideLayout: true });
  await expect.poll(() => width('frame')).toBe(1900 - 256);
  expect(await width('top')).toBe(1900);
  expect(await width('post-list')).toBe(1900 - 256 - 256 - 16);
  await expect(page.locator('#side')).toBeVisible();
  expect(await width('feed')).toBe(768); // 다른 너비 제한은 그대로 둔다

  await store({ hideSubInfo: true });
  await expect(page.locator('#side')).toBeHidden();
  await expect.poll(() => width('post-list')).toBe(1900 - 256);
  await expect(page.locator('#menu')).toBeVisible(); // 왼쪽 메뉴는 그대로다
  await page.screenshot({ path: test.info().outputPath('wide.png') });

  await store({ wideLayout: false });
  await expect.poll(() => width('frame')).toBe(1280);
  expect(await width('post-list')).toBe(1280);
});

test('넓게 보기는 게시물의 글줄도 넓히고, 이미지·표·영상의 제한은 바꾸지 않는다', async () => {
  const TEXT = ['p', 'h', 'center', 'right', 'summary', 'inner'];
  const KEPT = ['image', 'inner-image', 'preview', 'table-box', 'columns']; // 코네가 너비를 제한하지 않는 것
  const maxWidth = (id) => page.locator(`#${id}`).evaluate((el) => getComputedStyle(el).maxWidth);
  const sideScroll = () => page.evaluate(() => {
    const [html, doc] = [document.documentElement, document.getElementById('doc')];
    return Math.max(html.scrollWidth - html.clientWidth, doc.scrollWidth - doc.clientWidth);
  });
  await page.goto(POST_URL);
  await expect(page.locator('html')).toHaveAttribute('data-b64d', 'on');
  for (const id of [...TEXT, 'ul']) expect(await width(id), id).toBe(640);

  await store({ wideLayout: true });
  await expect.poll(() => width('frame')).toBeGreaterThan(1280);
  const full = await width('doc');
  expect(full).toBeGreaterThan(1300);
  for (const id of TEXT) expect(await width(id), id).toBe(full);
  expect(await width('ul')).toBe(full - 16); // 목록의 바깥 여백
  for (const id of KEPT) expect(await maxWidth(id), id).toBe('none');
  for (const id of ['img', 'inner-img']) expect(await width(id), id).toBe(900);
  expect(await width('table')).toBe(full);
  for (const id of ['video', 'inner-video']) expect(await width(id), id).toBe(640); // 너비가 100%라 풀면 높이가 화면을 넘는다
  expect(await width('small-sticker')).toBe(120);
  expect(await sideScroll()).toBe(0);
  await page.screenshot({ path: test.info().outputPath('wide-post.png') });

  // 좁은 창에서도 넘치지 않는다
  await page.setViewportSize({ width: 500, height: 700 });
  await expect.poll(() => width('doc')).toBeLessThan(500);
  expect(await sideScroll()).toBe(0);
  await page.setViewportSize({ width: 1900, height: 700 });

  await store({ wideLayout: false });
  await expect.poll(() => width('p')).toBe(640);
  for (const id of [...TEXT, 'ul']) expect(await width(id), id).toBe(640);
});

test('켜 두면 하이드레이션을 기다리지 않고 처음부터 넓게 보인다', async () => {
  await store({ wideLayout: true, hideSubInfo: true });
  hydrated = false;
  await page.goto(LIST_URL);
  await expect.poll(() => width('post-list'), { timeout: 1000 }).toBe(1900 - 256);
  await expect(page.locator('html')).not.toHaveAttribute('data-b64d', /./); // content.js는 아직 시작하지 않았다
});

test('자동 디코딩을 꺼도 그대로다', async () => {
  await store({ wideLayout: true, hideSubInfo: true, enabled: false });
  await expect(page.locator('html')).toHaveAttribute('data-b64d', 'off'); // content.js가 끈 설정까지 적용했다
  expect(await width('post-list')).toBe(1900 - 256);
  await expect(page.locator('#side')).toBeHidden();
});

test('글 작성 화면에서도 우측 칸을 없앤다', async () => {
  await page.goto(WRITE_URL);
  await store({ wideLayout: true });
  await expect.poll(() => width('editor')).toBe(1900 - 256 - 256 - 16);
  await expect(page.locator('#side')).toBeVisible();

  await store({ hideSubInfo: true });
  await expect(page.locator('#side')).toBeHidden();
  await expect.poll(() => width('editor')).toBe(1900 - 256);
  await expect(page.locator('#menu')).toBeVisible();
});

test('본문의 오른쪽이 아닌 칸은 숨기지 않는다', async () => {
  await page.locator('#feed').evaluate((el) => {
    el.innerHTML = '<div class="flex gap-4"><div id="other" class="hidden w-64 shrink-0 lg:block">설정 메뉴</div><div>설정</div></div>';
  });
  await store({ hideSubInfo: true });
  await expect(page.locator('#side')).toBeHidden();
  await expect(page.locator('#other')).toBeVisible();
});

test('팝업의 목록·화면 탭에서 켜고 끈다', async () => {
  const popup = await ctx.newPage();
  try {
    await popup.goto(popupUrl);
    await popup.getByRole('tab', { name: '목록·화면' }).click();
    const rows = popup.locator('#layout label.row');
    await expect(rows.locator('.title')).toHaveText(['창 너비에 맞춰 넓게 보기', '오른쪽 서브 소개·규칙 숨기기']);
    for (const input of await rows.locator('input').all()) await expect(input).not.toBeChecked();
    await popup.screenshot({ path: test.info().outputPath('popup.png') });

    await rows.nth(0).click();
    await expect.poll(() => width('frame')).toBe(1900 - 256);
    await rows.nth(1).click();
    await expect(page.locator('#side')).toBeHidden();
    await rows.nth(0).click();
    await rows.nth(1).click();
    await expect.poll(() => width('frame')).toBe(1280);
    await expect(page.locator('#side')).toBeVisible();
  } finally {
    await popup.close();
  }
});
