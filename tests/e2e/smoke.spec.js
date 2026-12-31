// E2E 스모크 테스트: 저장소 루트를 압축 해제된 확장으로 로드한 실제 Chromium에서
// 확장이 뜨는지, 콘텐츠 스크립트가 게시물의 Base64 문장을 풀어 보여 주는지 확인한다.
//
// - 확장은 헤드 모드에서만 로드되므로 headless: false. 화면이 없는 Linux에서는 xvfb-run -a로 실행한다.
// - 외부 사이트에는 접속하지 않는다. 콘텐츠 스크립트가 https://kone.gg/* 에만 주입되므로
//   그 주소의 요청을 가로채 tests/fixtures/kone-post.html 내용으로 응답하고, 나머지 요청은 모두 막는다.
//   DNS도 127.0.0.1 외에는 풀리지 않게 해서 가로채기에서 빠진 요청이 있어도 밖으로 나가지 않는다.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { test, expect, chromium } = require('@playwright/test');
const { articleId } = require('../../src/lib/article-list.js');
const { uuid, encodeList } = require('../fixtures/article-list.js');

const ROOT = path.resolve(__dirname, '..', '..');
const MANIFEST = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
const POST_URL = 'https://kone.gg/s/e2e/smoke-post';
const LIST_URL = 'https://kone.gg/s/e2e';

/** 이슈 #26 예시 원문: 76자 줄 4개. 첫 줄과 마지막 줄만 혼자 풀린다(fixture의 #p-split-*, #c-split 등). */
const SPLIT_LINES = [
  '7J20IOuMk+q4gOydgCDspITrsJTqv4jrkJwg6ri0IEJhc2U2NCDtmZXsnbjsmqnsnoXri4jri6Qu',
  'IOyXrOufrCDspITroZwg64KY64mcIOuNqeyWtOumrOulvCDtlZjrgpjroZwg7J207Ja0IOu2meyX',
  'rCDtkoAg7IiYIOyeiOuKlOyngCDrtIXri4jri6QuIOqwgOyatOuNsCDspITsnYAg7Zi87J6Q7ISc',
  'IO2SgOumrOyngCDslYrsirXri4jri6QuIOyEseqzteyeheuLiOuLpC4=',
];
const SPLIT_TEXT =
  '이 댓글은 줄바꿈된 긴 Base64 확인용입니다. 여러 줄로 나뉜 덩어리를 하나로 이어 붙여 풀 수 있는지 봅니다. 가운데 줄은 혼자서 풀리지 않습니다. 성공입니다.';
/** 첫 줄·마지막 줄만 혼자 풀었을 때의 결과(잇지 않는 경우) */
const SPLIT_FIRST_ALONE = '이 댓글은 줄바꿈된 긴 Base64 확인용입니다.';
const SPLIT_LAST_ALONE = '풀리지 않습니다. 성공입니다.';
/** fixture #c-multi의 원문(76자 줄 3개, 어느 줄도 혼자 풀리지 않음)과 이어 붙여 푼 결과 */
const MULTI_LINES = [
  '7J20IOuMk+q4gOydgCDspITrsJTqv4jrkJwg6ri0IEJhc2U2NCDsmIjsi5zsnoXri4jri6QuIOuM',
  'k+q4gCDsubjsl5Ag67aZ7JesIOuEo+ycvOuptCDsnbztnZTsl6zshK8g6riA7J6Q66eI64ukIOyk',
  'hOydtCDrsJTrgIzslrQg7Jes65+sIOykhOuhnCDrs7TsnoXri4jri6Qu',
];
const MULTI_TEXT =
  '이 댓글은 줄바꿈된 긴 Base64 예시입니다. 댓글 칸에 붙여 넣으면 일흔여섯 글자마다 줄이 바뀌어 여러 줄로 보입니다.';
/**
 * 2줄짜리 Base64(fixture의 #p-two-*, #c-two): 예시 문장을 Base64로 만들어 76자마다 나눈 것.
 * 76자 줄 하나 + 40자 마지막 줄이라 넓은 줄이 하나뿐이고, 두 줄 모두 혼자서는 풀리지 않는다.
 */
const TWO_LINES = [
  '65GQIOykhOuhnCDrgpjriZjripQg7KGw6riIIOynp+ydgCDrrLjsnqXsnoXri4jri6QuIOydtCDs',
  'oJXrj4Qg6ri47J2064qUIO2dlO2VqeuLiOuLpC4=',
];
const TWO_TEXT = '두 줄로 나뉘는 조금 짧은 문장입니다. 이 정도 길이는 흔합니다.';

/**
 * fixture 게시물 페이지에서 가짜 chrome API·콘텐츠 스크립트를 직접 불러오는 부분을 뺀다.
 * 이 테스트에서는 실제 확장이 콘텐츠 스크립트와 CSS를 주입한다.
 */
function postFixtureHtml() {
  const html = fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', 'kone-post.html'), 'utf8');
  return html
    .replace(/<script\b[\s\S]*?<\/script>/g, '')
    .replace(/<link rel="stylesheet"[^>]*>/g, '');
}

/** 목록 fixture: 행을 만드는 인라인 스크립트는 남기고, 불러오는 스크립트(가짜 API·콘텐츠 스크립트)만 뺀다. */
function listFixtureHtml() {
  const html = fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', 'kone-list.html'), 'utf8');
  return html.replace(/<script src=[^>]*><\/script>/g, '').replace(/<link rel="stylesheet"[^>]*>/g, '');
}

/** @type {import('@playwright/test').BrowserContext} */
let context;
let extensionId;

/** 로드된 확장의 ID. 잠든 서비스 워커에 기대지 않도록 chrome://extensions의 developerPrivate API로 찾는다. */
async function findExtension() {
  const page = await context.newPage();
  await page.goto('chrome://extensions/');
  const extensions = await page.evaluate(() => chrome.developerPrivate.getExtensionsInfo());
  await page.close();
  const ours = extensions.find((e) => e.location === 'UNPACKED' && e.name === MANIFEST.name);
  return { ours, names: extensions.map((e) => e.name) };
}

async function getExtensionId() {
  if (!extensionId) extensionId = (await findExtension()).ours.id;
  return extensionId;
}

test.beforeAll(async () => {
  context = await chromium.launchPersistentContext('', {
    headless: false,
    args: [
      `--disable-extensions-except=${ROOT}`,
      `--load-extension=${ROOT}`,
      '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1',
    ],
  });

  const fixture = postFixtureHtml();
  const listFixture = listFixtureHtml();
  // 웹 요청만 가로챈다. chrome-extension:// 등 브라우저 내부 주소(팝업의 스크립트·CSS)는 그대로 둔다.
  await context.route((url) => /^(https?|wss?):$/.test(url.protocol), (route) => {
    if (route.request().url() === POST_URL) {
      return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: fixture });
    }
    if (route.request().url() === LIST_URL) {
      return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: listFixture });
    }
    return route.abort('blockedbyclient');
  });
});

test.afterAll(async () => {
  await context?.close();
});

test('확장이 로드되고 확장 ID로 팝업이 열린다', async () => {
  const { ours, names } = await findExtension();
  expect(ours, `로드된 확장: ${names.join(', ')}`).toBeTruthy();
  expect(ours.state).toBe('ENABLED');
  expect(ours.version).toBe(MANIFEST.version);
  expect(ours.id).toMatch(/^[a-p]{32}$/);
  extensionId = ours.id;

  // 팝업 페이지가 확장 API로 manifest 버전을 읽어 표시한다.
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/${MANIFEST.action.default_popup}`);
  await expect(page.locator('#version')).toHaveText(`v${MANIFEST.version}`);
  await expect(page.locator('#enabled')).toBeChecked();
  // 링크 만료 표시가 외부 사이트에 접속한다는 것을 팝업에서 알린다
  const linkRow = page.locator('label.row', { hasText: '링크 만료 표시' });
  await expect(linkRow.locator('.desc')).toHaveText('링크 사이트에 접속해 만료 여부를 확인합니다');
  await expect(linkRow.locator('input[data-key="linkStatus"]')).toBeChecked();
  await expect(page.locator('#refresh-seconds')).toHaveValue('auto');
  await expect(page.getByRole('tab')).toHaveText(['디코딩·작품', '목록·화면', '메모·차단']);
  await expect(page.locator('#decode')).toBeVisible();
  // 범위: 게시물 제목 → 게시물 본문 → 게시물 댓글 → 글 목록 순서이고, 댓글은 기본으로 켜져 있다
  await expect(page.locator('#areas label')).toHaveText(['제목', '본문', '댓글', '글 목록']);
  const keys = await page.locator('#areas input[data-key]').evaluateAll((els) => els.map((e) => e.dataset.key));
  expect(keys).toEqual(['areaTitle', 'areaBody', 'areaComment', 'areaList']);
  await expect(page.locator('#areas label', { hasText: '글 목록' })).toHaveAttribute('title', '게시판, 검색, 홈 화면, 프로필의 글 제목');
  await expect(page.locator('input[data-key="areaComment"]')).toBeChecked();
  await page.close();
});

test('게시물의 Base64 문장이 디코딩되어 보인다', async () => {
  const page = await context.newPage();
  await page.goto(POST_URL);

  // 한글 문장
  const ko = page.locator('#p-ko .b64d');
  await expect(ko).toHaveAttribute('data-b64d-decoded', '안녕하세요');
  await expect(page.locator('#p-ko')).toContainText('안녕하세요');

  // https:// 주소는 카드로
  await expect(page.locator('#p-url .b64d-card')).toHaveAttribute('data-b64d-host', 'example.com');

  // 두 번 인코딩된 문장도 끝까지
  const dbl = page.locator('#p-dbl .b64d');
  await expect(dbl).toHaveAttribute('data-b64d-decoded', 'https://example.com/nested');
  await expect(dbl).toHaveAttribute('data-b64d-depth', '2');

  // 제목: 짧은 Base64와 패딩(=)을 뗀 11자, 작품 코드는 그대로
  const title = page.locator('#post-article header h1');
  await expect(title.locator('.b64d')).toHaveCount(2);
  await expect(title.locator('.b64d').nth(0)).toHaveAttribute('data-b64d-decoded', 'C');
  await expect(title.locator('.b64d').nth(1)).toHaveAttribute('data-b64d-decoded', 'SamplesX');
  await expect(title).toContainText('RJ071591');

  // /로 붙은 Base64는 그 조각만, 주소 경로는 그대로
  const slash = page.locator('#p-slash .b64d');
  await expect(slash).toHaveCount(1);
  await expect(slash).toHaveAttribute('data-b64d-decoded', 'FooMakerHD');
  await expect(page.locator('#p-slash')).toContainText('[후타/');
  await expect(page.locator('#p-slash')).toContainText('https://example.com/Rm9vTWFrZXJIRA==');

  // 확장 CSS(content.css)가 주입돼 칩의 배경이 그려진다
  await expect(ko).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');

  // 일반 글은 그대로
  await expect(page.locator('#p-none .b64d')).toHaveCount(0);

  // 패딩을 뗀 짧은 작가 이름은 풀고, Base64가 아닌 이름은 그대로
  const names = page.locator('#p-names .b64d');
  await expect(names).toHaveCount(3);
  await expect(names.nth(0)).toHaveAttribute('data-b64d-decoded', 'FAKE');
  await expect(names.nth(1)).toHaveAttribute('data-b64d-decoded', 'Fake3D');
  await expect(names.nth(2)).toHaveAttribute('data-b64d-decoded', 'TOYかな');
  await expect(page.locator('#p-names')).toContainText('Pencil, Cabbage12');

  await page.close();
});

test('풀린 주소에 다른 글이 붙어 있으면 카드로 만들지 않고 주소만 링크로 만든다', async () => {
  const url = 'https://a.example/c/abc';
  const cases = {
    plain: [url, [url]],
    password: [`${url}비번1234`, [url]],
    two: [`${url},https://b.example/2`, [url, 'https://b.example/2']],
    bar: [`${url}|pw1234`, [url]],
    dot: [`${url}.`, [url]],
  };
  const page = await context.newPage();
  await page.goto(POST_URL);
  await page.evaluate((texts) => {
    for (const [name, text] of Object.entries(texts)) {
      document.querySelector('#post-article .article-prose').append(Object.assign(document.createElement('p'), { id: `one-${name}`, textContent: text }));
    }
  }, Object.fromEntries(Object.entries(cases).map(([name, [text]]) => [name, Buffer.from(text).toString('base64')])));
  for (const [name, [text, urls]] of Object.entries(cases)) {
    const result = page.locator(`#one-${name} .b64d`);
    await expect(result).toHaveAttribute('data-b64d-decoded', text);
    await expect(result.locator('a')).toHaveText(urls);
    expect(await result.locator('a').evaluateAll((els) => els.map((el) => el.getAttribute('href')))).toEqual(urls);
    await expect(page.locator(`#one-${name} .b64d-card`)).toHaveCount(name === 'plain' ? 1 : 0);
  }
  await page.close();
});

test.describe('시작 시점', () => {
  const ANNOUNCER = /<div id="svelte-announcer"[^>]*><\/div>/;
  const SLOW_IMAGE = 'https://kone.gg/e2e-slow.png';
  /** @type {import('@playwright/test').Page} */
  let page;

  /** 화면 준비 신호가 없는 게시물 페이지를 연다. */
  async function open(extra, options) {
    const html = postFixtureHtml();
    expect(html).toMatch(ANNOUNCER);
    const body = html.replace(ANNOUNCER, extra);
    await page.route(POST_URL, (route) => route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body }));
    await page.goto(POST_URL, options);
  }

  test.beforeEach(async () => {
    page = await context.newPage();
  });

  test.afterEach(async () => {
    await page.close();
  });

  test('느린 이미지를 기다리지 않고, 페이지가 하이드레이션을 마치면 바로 시작한다', async () => {
    let release;
    const held = new Promise((resolve) => { release = resolve; });
    await page.route(SLOW_IMAGE, async (route) => {
      await held;
      await route.abort();
    });
    try {
      await open(`<img src="${SLOW_IMAGE}" alt="">`, { waitUntil: 'domcontentloaded' });
      // 하이드레이션 전에는 페이지의 글자를 건드리지 않는다
      await page.waitForTimeout(500);
      await expect(page.locator('html')).not.toHaveAttribute('data-b64d', /.*/);
      await expect(page.locator('.b64d')).toHaveCount(0);

      await page.evaluate(() => {
        const div = document.createElement('div');
        div.id = 'svelte-announcer';
        document.body.append(div);
      });
      await expect(page.locator('#p-ko .b64d')).toHaveAttribute('data-b64d-decoded', '안녕하세요');
      expect(await page.evaluate(() => document.readyState)).toBe('interactive'); // 이미지는 아직 받는 중이다
    } finally {
      release();
    }
  });

  test('준비 신호가 끝내 없어도 페이지를 다 받은 뒤에는 시작한다', async () => {
    await open('');
    await expect(page.locator('#svelte-announcer')).toHaveCount(0);
    await expect(page.locator('#p-ko .b64d')).toHaveAttribute('data-b64d-decoded', '안녕하세요');
  });
});

test.describe('댓글', () => {
  /** @type {import('@playwright/test').Page} */
  let page;

  test.beforeEach(async () => {
    page = await context.newPage();
    await page.goto(POST_URL);
    await expect(page.locator('#c-text .b64d')).toHaveCount(1);
  });

  test.afterEach(async () => {
    await page?.close();
  });

  test('기본 설정에서 댓글 문장·주소·답글이 풀리고, 줄마다 텍스트 노드로 나뉜 여러 줄 Base64는 한 덩어리로 풀린다', async () => {
    await expect(page.locator('#c-text .b64d')).toHaveAttribute('data-b64d-decoded', '안녕하세요');
    await expect(page.locator('#c-text')).toContainText('좋은 글 감사합니다');

    const card = page.locator('#c-url .b64d-card');
    await expect(card).toHaveAttribute('data-b64d-host', 'example.com');
    await expect(card.locator('.b64d-url')).toHaveAttribute('href', 'https://example.com/comment');

    // 여러 줄 댓글: 실제 코네처럼 줄마다 별도 텍스트 노드(사이에 주석 노드와 "\n" 텍스트 노드)로 그려진다.
    // 기대값 변경(이슈 #26): 예전에는 줄마다 노드가 나뉘어 한 덩어리로 풀리지 않는 것이 한계였고(세 줄 모두 원문 그대로),
    // 이제는 줄을 이어 붙여 첫 줄 자리에 결과 하나로 푼다. 나머지 줄과 줄 사이 "\n" 노드는 비워 빈 줄이 남지 않는다.
    const multi = page.locator('#c-multi .b64d');
    await expect(multi).toHaveCount(1);
    await expect(multi).toHaveAttribute('data-b64d-decoded', MULTI_TEXT);
    await expect(multi).toHaveAttribute('data-b64d-original', MULTI_LINES.join('\n'));
    expect(await page.locator('#c-multi').evaluate((div) => div.textContent)).toBe(`긴 글 올립니다\n${MULTI_TEXT}\n끝`);

    await expect(page.locator('#c-reply .b64d')).toHaveAttribute('data-b64d-decoded', '답글입니다');
    await expect(page.locator('#c-edited .b64d')).toHaveAttribute('data-b64d-decoded', '고마워요');
  });

  test('닉네임·시간·수정됨·버튼·코네콘·입력창은 그대로', async () => {
    // 기대값 변경(이슈 #26): 예전에는 4개(문장, 주소, 답글, 수정한 댓글)였다. 여러 줄 댓글이 한 덩어리로 풀리고
    // fixture에 여러 줄 댓글들이 늘어 8개다: 위 4개 + #c-multi 묶음 1 + #c-split 묶음 1
    // + 서로 다른 두 댓글에 나뉜 줄(#c-cross-a 첫 줄, #c-cross-b 마지막 줄이 각자 풀림) 2.
    // 기대값 변경(PR #27 검토): 8 → 9. 2줄짜리 Base64 댓글(#c-two)을 fixture에 더했고, 넓은 줄 후보 기준을
    // 1개로 낮춰 이 댓글이 묶음 1개로 풀린다.
    await expect(page.locator('#post-comment .b64d')).toHaveCount(9);
    await expect(page.locator('#nick-b64')).toHaveText('RkFLRQ');
    await expect(page.locator('#comment-90002 a[aria-label="RkFLRQ"]')).toHaveCount(1);
    await expect(page.locator('#time-text')).toHaveText('59분 전');
    await expect(page.locator('#edited-mark')).toHaveText('(3분 전 수정됨)');
    for (const sel of ['#post-comment button', '#c-kcon', '#comment-input', '#comment-90002 .flex.min-h-6']) {
      await expect(page.locator(`${sel} .b64d`)).toHaveCount(0);
    }
    await expect(page.locator('#comment-input')).toHaveValue('7JWI64WV7ZWY7IS47JqU');
    await expect(page.locator('#post-comment button', { hasText: '댓글 쓰기' })).toHaveText('댓글 쓰기');
  });

  test('디코딩한 글자·카드 버튼을 눌러도 댓글 행의 클릭 처리로 퍼지지 않는다', async () => {
    const row = page.locator('#row-text');
    const rowUrl = page.locator('#row-url');
    const rowReply = page.locator('#row-reply');

    // 행의 다른 곳을 누르면 횟수가 는다(흉내 처리가 동작하는지 확인)
    await page.locator('#time-text').click();
    await expect(row).toHaveAttribute('data-row-clicks', '1');

    // 디코딩한 글자를 누르면 원문 말풍선이 열리고, 행 횟수는 그대로
    await page.locator('#c-text .b64d').click();
    await expect(page.locator('.b64d-pop')).toBeVisible();
    await expect(page.locator('.b64d-pop-raw')).toHaveText('7JWI64WV7ZWY7IS47JqU');
    await expect(row).toHaveAttribute('data-row-clicks', '1');

    // 다시 누르면 닫힌다
    await page.locator('#c-text .b64d').click();
    await expect(page.locator('.b64d-pop')).toHaveCount(0);
    await expect(row).toHaveAttribute('data-row-clicks', '1');

    // 답글도 같다
    await page.locator('#c-reply .b64d').click();
    await expect(page.locator('.b64d-pop')).toBeVisible();
    await expect(rowReply).toHaveAttribute('data-row-clicks', '0');
    await expect(row).toHaveAttribute('data-row-clicks', '1');

    // 카드의 원문 보기·복사 버튼
    const card = page.locator('#c-url .b64d-card');
    await card.locator('.b64d-toggle').click();
    await expect(card).toHaveAttribute('data-b64d-showing', 'original');
    await card.locator('.b64d-copy').click();
    await expect(rowUrl).toHaveAttribute('data-row-clicks', '0');

    // 카드 링크: 행으로 퍼지지 않고, 링크의 기본 동작(열기)은 막지 않는다.
    // 밖으로 나가지 않게 주소를 페이지 안 앵커로 바꾸고 클릭 이벤트를 직접 보낸다.
    await card.locator('.b64d-toggle').click();
    await expect(card).toHaveAttribute('data-b64d-showing', 'decoded');
    const notPrevented = await card.locator('.b64d-url').evaluate((a) => {
      a.removeAttribute('target');
      a.setAttribute('href', '#card-link');
      return a.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    });
    expect(notPrevented).toBe(true);
    await expect.poll(() => page.evaluate(() => location.hash)).toBe('#card-link');
    await expect(rowUrl).toHaveAttribute('data-row-clicks', '0');
  });

  test('댓글 더 불러오기처럼 새로 그려진 댓글도 풀린다', async () => {
    await page.evaluate(() => {
      const c = document.getElementById('comment-90005').cloneNode(true);
      c.id = 'comment-90007';
      c.querySelector('#edited-mark').remove();
      const body = c.querySelector('#c-edited');
      body.id = 'c-late';
      body.textContent = '나중에: 7IOI66GcIOuLrOumsCDrjJPquIDsnoXri4jri6Q=';
      document.getElementById('comment-list').append(c);
    });
    await expect(page.locator('#c-late .b64d')).toHaveAttribute('data-b64d-decoded', '새로 달린 댓글입니다');
  });

  test('팝업에서 "댓글"을 끄면 열린 게시물의 댓글이 원문으로 돌아오고 본문은 그대로 풀려 있다', async () => {
    const id = await getExtensionId();
    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${id}/${MANIFEST.action.default_popup}`);
    const toggle = popup.locator('input[data-key="areaComment"]');
    await expect(toggle).toBeChecked();

    try {
      await popup.locator('#areas label', { hasText: '댓글' }).click();
      await expect(toggle).not.toBeChecked();

      await expect(page.locator('#post-comment .b64d')).toHaveCount(0);
      await expect(page.locator('#c-text')).toHaveText('좋은 글 감사합니다 7JWI64WV7ZWY7IS47JqU');
      await expect(page.locator('#c-url')).toHaveText('링크 aHR0cHM6Ly9leGFtcGxlLmNvbS9jb21tZW50');
      // 여러 줄 댓글 묶음도 원래 줄로 돌아온다
      expect(await page.locator('#c-multi').evaluate((div) => div.textContent)).toBe(
        `긴 글 올립니다\n${MULTI_LINES.join('\n')}\n끝`,
      );
      await expect(page.locator('#p-split-1 .b64d')).toHaveAttribute('data-b64d-decoded', SPLIT_TEXT);
      await expect(page.locator('#p-ko .b64d')).toHaveAttribute('data-b64d-decoded', '안녕하세요');
      await expect(page.locator('#post-article header h1 .b64d')).toHaveCount(2);
    } finally {
      // 다음 테스트를 위해 다시 켠다
      if (!(await toggle.isChecked())) await popup.locator('#areas label', { hasText: '댓글' }).click();
    }
    await expect(toggle).toBeChecked();
    await expect(page.locator('#c-text .b64d')).toHaveAttribute('data-b64d-decoded', '안녕하세요');
    await popup.close();
  });
});

// 이슈 #26: 코네는 여러 줄 Base64를 줄마다 다른 노드로 그린다(본문은 줄마다 <p>, 댓글은 줄마다 텍스트 노드).
// 줄을 이어 붙여 첫 Base64 줄 자리에 결과 하나로 풀고, 프레임워크 노드는 지우거나 옮기지 않는다.
test.describe('여러 노드에 나뉜 Base64', () => {
  /** @type {import('@playwright/test').Page} */
  let page;

  /** 처리 전에 잡아 둔 노드 참조(페이지 쪽 window.__b64dRefs)가 모두 문서에 붙어 있는지 */
  const refsConnected = () =>
    page.evaluate(() => {
      const r = window.__b64dRefs;
      const all = [...r.body.flatMap((x) => [x.p, ...x.children.map((c) => c.node)]), ...r.comment, ...r.multi].map((c) => c.node || c);
      return all.length > 0 && all.every((n) => n.isConnected);
    });

  /** 처리 전 노드 구조·내용과 지금이 같은지. 다른 곳을 문장으로 돌려준다(같으면 빈 배열). */
  const diffFromOriginal = () =>
    page.evaluate(() => {
      const r = window.__b64dRefs;
      const out = [];
      const same = (parent, list, name) => {
        const now = [...parent.childNodes];
        if (now.length !== list.length || now.some((n, i) => n !== list[i].node)) out.push(`${name}: 자식 노드 구조가 다름`);
        list.forEach((c, i) => {
          if (c.data !== null && c.node.data !== c.data) out.push(`${name}[${i}]: ${JSON.stringify(c.node.data)}`);
        });
      };
      for (const x of r.body) {
        same(x.p, x.children, x.p.id);
        if (x.p.hasAttribute('data-b64d-hidden')) out.push(`${x.p.id}: 숨김 속성이 남음`);
      }
      same(document.getElementById('c-split'), r.comment, 'c-split');
      same(document.getElementById('c-multi'), r.multi, 'c-multi');
      return out;
    });

  test.beforeEach(async () => {
    page = await context.newPage();
    // 확장이 처리하기 전(DOMContentLoaded)에 프레임워크가 들고 있을 노드 참조와 내용을 잡아 둔다.
    // 콘텐츠 스크립트는 load 뒤에 설정을 읽고 나서 처리를 시작한다.
    await page.addInitScript(() => {
      document.addEventListener('DOMContentLoaded', () => {
        const snap = (el) => [...el.childNodes].map((node) => ({ node, data: node.nodeType === Node.TEXT_NODE ? node.data : null }));
        window.__b64dRefs = {
          body: [...document.querySelectorAll('[id^="p-split-"]')].map((p) => ({ p, children: snap(p) })),
          comment: snap(document.getElementById('c-split')),
          multi: snap(document.getElementById('c-multi')),
        };
      });
    });
    await page.goto(POST_URL);
    await expect(page.locator('#c-split .b64d')).toHaveCount(1);
  });

  test.afterEach(async () => {
    await page?.close();
  });

  test('본문: 줄마다 <p>로 나뉜 Base64가 첫 줄 자리에 한 덩어리로 풀리고 나머지 줄은 숨는다', async () => {
    const results = page.locator('[id^="p-split-"] .b64d');
    await expect(results).toHaveCount(1);
    const result = page.locator('#p-split-1 .b64d');
    await expect(result).toHaveAttribute('data-b64d-decoded', SPLIT_TEXT);
    await expect(result).toHaveAttribute('data-b64d-original', SPLIT_LINES.join('\n'));
    await expect(result).toBeVisible();
    for (const id of ['#p-split-2', '#p-split-3', '#p-split-4']) {
      await expect(page.locator(id)).toHaveAttribute('data-b64d-hidden', '');
      await expect(page.locator(id)).toBeHidden();
    }
    await expect(page.locator('#p-split-before')).toBeVisible();
    await expect(page.locator('#p-split-before')).toHaveText('아래는 줄바꿈된 긴 Base64입니다');
    await expect(page.locator('#p-split-after')).toBeVisible();
    await expect(page.locator('#p-split-after')).toHaveText('본문 끝 문단');
    expect(await refsConnected()).toBe(true);
  });

  test('댓글: 줄마다 텍스트 노드로 나뉜 Base64가 한 덩어리로 풀리고 빈 줄이 남지 않는다', async () => {
    const result = page.locator('#c-split .b64d');
    await expect(result).toHaveCount(1);
    await expect(result).toHaveAttribute('data-b64d-decoded', SPLIT_TEXT);
    await expect(result).toHaveAttribute('data-b64d-original', SPLIT_LINES.join('\n'));
    // 앞뒤 글은 보이고, 나머지 줄과 줄 사이 "\n" 노드는 비워져 빈 줄이 없다
    const text = await page.locator('#c-split').evaluate((div) => div.textContent);
    expect(text).toBe(`긴 글 올립니다\n${SPLIT_TEXT}\n끝`);
    await expect(page.locator('#c-split')).toContainText('긴 글 올립니다');
    await expect(page.locator('#c-split')).toContainText('끝');
    expect(await refsConnected()).toBe(true);
  });

  test('2줄짜리(76자 + 40자, 두 줄 모두 혼자서는 안 풀림)도 본문·댓글에서 한 덩어리로 풀린다', async () => {
    // 본문: 첫 줄 자리에 결과 하나, 둘째 <p>는 숨는다. 앞뒤 보통 문단은 그대로 보인다.
    await expect(page.locator('[id^="p-two-"] .b64d')).toHaveCount(1);
    const body = page.locator('#p-two-1 .b64d');
    await expect(body).toHaveAttribute('data-b64d-decoded', TWO_TEXT);
    await expect(body).toHaveAttribute('data-b64d-original', TWO_LINES.join('\n'));
    await expect(body).toBeVisible();
    await expect(page.locator('#p-two-2')).toHaveAttribute('data-b64d-hidden', '');
    await expect(page.locator('#p-two-2')).toBeHidden();
    await expect(page.locator('#p-two-before')).toBeVisible();
    await expect(page.locator('#p-two-before')).toHaveText('짧은 문장도 두 줄로 나뉩니다');
    await expect(page.locator('#p-two-after')).toBeVisible();
    await expect(page.locator('#p-two-after')).toHaveText('두 줄 예시 끝');

    // 댓글: 결과 하나, 둘째 줄과 줄 사이 "\n" 노드는 비워져 빈 줄이 남지 않는다.
    const comment = page.locator('#c-two .b64d');
    await expect(comment).toHaveCount(1);
    await expect(comment).toHaveAttribute('data-b64d-decoded', TWO_TEXT);
    await expect(comment).toHaveAttribute('data-b64d-original', TWO_LINES.join('\n'));
    const text = await page.locator('#c-two').evaluate((div) => div.textContent);
    expect(text).toBe(`짧은 두 줄 올립니다\n${TWO_TEXT}\n끝`);
  });

  test('댓글 묶음 결과를 눌러도 댓글 행 클릭으로 퍼지지 않고, 말풍선에 줄바꿈을 포함한 원문이 나온다', async () => {
    const row = page.locator('#row-split');
    await page.locator('#c-split .b64d').click();
    await expect(page.locator('.b64d-pop')).toBeVisible();
    expect(await page.locator('.b64d-pop-raw').evaluate((el) => el.textContent)).toBe(SPLIT_LINES.join('\n'));
    await expect(row).toHaveAttribute('data-row-clicks', '0');
    await page.locator('#c-split .b64d').click();
    await expect(page.locator('.b64d-pop')).toHaveCount(0);
    await expect(row).toHaveAttribute('data-row-clicks', '0');
  });

  test('묶음의 첫 줄 앞과 마지막 줄 뒤에 있는 다른 Base64도 풀리고, 끄거나 줄이 바뀌면 남는 것이 없다', async () => {
    const enc = (s) => Buffer.from(s).toString('base64');
    const lines = [`먼저 ${enc('첫 비밀번호')} 다음 ${TWO_LINES[0]}`, `${TWO_LINES[1]} 비번: ${enc('password')} 끝`];
    await page.evaluate((texts) => {
      const box = document.createElement('div');
      box.append(...texts.map((text) => Object.assign(document.createElement('p'), { className: 'edge', textContent: text })));
      window.edges = [...box.children].map((p) => p.firstChild);
      document.querySelector('#post-article .article-prose').append(document.createElement('hr'), box);
    }, lines);
    const edge = page.locator('p.edge');
    const decoded = () => edge.locator('.b64d').evaluateAll((els) => els.map((el) => el.dataset.b64dDecoded));
    await expect.poll(decoded).toEqual(['첫 비밀번호', TWO_TEXT, 'password']);
    await expect(edge.nth(0)).toHaveText(`먼저 첫 비밀번호 다음 ${TWO_TEXT}`);
    await expect(edge.nth(1)).toHaveText('비번: password 끝');

    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${await getExtensionId()}/${MANIFEST.action.default_popup}`);
    const setEnabled = (enabled) => popup.evaluate((v) => chrome.storage.sync.set({ enabled: v }), enabled);
    try {
      await setEnabled(false);
      await expect(edge.locator('.b64d')).toHaveCount(0);
      expect(await page.evaluate(() => window.edges.map((n) => [n.data, n.parentElement.childNodes.length]))).toEqual(lines.map((l) => [l, 1]));
    } finally {
      await setEnabled(true);
    }
    await popup.close();
    await expect.poll(decoded).toEqual(['첫 비밀번호', TWO_TEXT, 'password']);

    // 프레임워크가 마지막 줄을 바꾸면 그 줄에 붙인 것도 사라진다
    await page.evaluate(() => { window.edges[1].data = '새 글'; });
    await expect(edge.nth(1)).toHaveText('새 글');
    await expect.poll(decoded).toEqual(['첫 비밀번호']);
  });

  test('팝업에서 끄면 원래 텍스트·노드 구조로 돌아오고, 다시 켜면 다시 풀린다', async () => {
    const id = await getExtensionId();
    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${id}/${MANIFEST.action.default_popup}`);
    const toggle = popup.locator('#enabled');
    await expect(toggle).toBeChecked();
    try {
      await popup.locator('label.main-toggle').click();
      await expect(toggle).not.toBeChecked();
      await expect(page.locator('.b64d')).toHaveCount(0);
      await expect(page.locator('[data-b64d-hidden]')).toHaveCount(0);
      expect(await diffFromOriginal()).toEqual([]);
      expect(await refsConnected()).toBe(true);
    } finally {
      if (!(await toggle.isChecked())) await popup.locator('label.main-toggle').click();
    }
    await expect(toggle).toBeChecked();
    await expect(page.locator('#c-split .b64d')).toHaveAttribute('data-b64d-decoded', SPLIT_TEXT);
    await expect(page.locator('#p-split-1 .b64d')).toHaveAttribute('data-b64d-decoded', SPLIT_TEXT);
    await expect(page.locator('#c-multi .b64d')).toHaveAttribute('data-b64d-decoded', MULTI_TEXT);
    expect(await refsConnected()).toBe(true);
    await popup.close();
  });

  test('프레임워크가 줄 노드 하나의 내용을 바꾸면 묶음이 되돌려지고 남은 결과가 없다', async () => {
    await expect(page.locator('#c-multi .b64d')).toHaveCount(1);
    // fixture의 "여러 줄 댓글의 줄 하나 바꾸기" 버튼과 같은 동작(E2E에서는 fixture 스크립트를 빼므로 직접 바꾼다).
    // #c-multi 텍스트 노드 순서: 글, "\n", 줄1, "\n", 줄2, "\n", 줄3, "\n", 끝. 줄2(지금은 비워진 노드)를 바꾼다.
    await page.evaluate(() => {
      window.__b64dRefs.multi.filter((c) => c.data !== null)[4].node.data = '이 줄은 프레임워크가 다시 그렸습니다';
    });
    // #c-multi는 어느 줄도 혼자 풀리지 않으므로 되돌린 뒤에는 결과가 하나도 없다
    await expect(page.locator('#c-multi .b64d')).toHaveCount(0);
    const texts = await page.evaluate(() =>
      window.__b64dRefs.multi.filter((c) => c.data !== null).map((c) => [c.node.isConnected, c.node.data, c.data]));
    texts.forEach(([connected, now, before], i) => {
      expect(connected).toBe(true);
      // 바뀐 노드는 프레임워크 값을 유지하고(덮어쓰지 않음), 나머지는 원래 내용으로 돌아온다
      expect(now).toBe(i === 4 ? '이 줄은 프레임워크가 다시 그렸습니다' : before);
    });
    // 다른 묶음은 그대로
    await expect(page.locator('#c-split .b64d')).toHaveAttribute('data-b64d-decoded', SPLIT_TEXT);
  });

  test('잇지 않는 경우는 지금처럼 줄마다 따로 풀리거나 원문 그대로다', async () => {
    // 줄마다 따로 쓴 Base64 문장(64자, 각자 풀림)이 이어진 <p>
    await expect(page.locator('#p-each-1 .b64d')).toHaveAttribute('data-b64d-decoded', '가나다라마바사아자차카타파하가나');
    await expect(page.locator('#p-each-2 .b64d')).toHaveAttribute('data-b64d-decoded', '하파타카차자아사바마라다나가하파');

    // 빈 <p>가 끼인 넓은 줄: 혼자 풀리는 첫 줄·마지막 줄만 따로 풀리고 가운데 줄은 원문 그대로, 숨김 없음
    await expect(page.locator('#p-gap-1 .b64d')).toHaveAttribute('data-b64d-decoded', SPLIT_FIRST_ALONE);
    await expect(page.locator('#p-gap-4 .b64d')).toHaveAttribute('data-b64d-decoded', SPLIT_LAST_ALONE);
    await expect(page.locator('#p-gap-2')).toHaveText(SPLIT_LINES[1]);
    await expect(page.locator('#p-gap-3')).toHaveText(SPLIT_LINES[2]);
    await expect(page.locator('[id^="p-gap-"][data-b64d-hidden], [id^="p-each-"][data-b64d-hidden]')).toHaveCount(0);

    // 서로 다른 두 댓글에 나뉜 줄은 잇지 않는다
    await expect(page.locator('#c-cross-a .b64d')).toHaveCount(1);
    await expect(page.locator('#c-cross-a .b64d')).toHaveAttribute('data-b64d-decoded', SPLIT_FIRST_ALONE);
    await expect(page.locator('#c-cross-a')).toContainText(SPLIT_LINES[1]);
    await expect(page.locator('#c-cross-b .b64d')).toHaveCount(1);
    await expect(page.locator('#c-cross-b .b64d')).toHaveAttribute('data-b64d-decoded', SPLIT_LAST_ALONE);
    await expect(page.locator('#c-cross-b')).toContainText(SPLIT_LINES[2]);
  });
});

test('설정을 바꾸면 글 목록 제목이 원래 텍스트 노드로 돌아오고, 그 뒤 행이 재사용돼도 예전 글자가 남지 않는다', async () => {
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${await getExtensionId()}/${MANIFEST.action.default_popup}`);
  const toggle = popup.locator('input[data-key="areaList"]');
  const row = popup.locator('#areas label', { has: toggle });
  const list = await context.newPage();
  /** 행마다 데스크톱·모바일 제목의 [글자, 자식 노드 수] */
  const titles = () => list.locator('#list a.row').evaluateAll((rows) =>
    rows.map((a) => [...a.querySelectorAll('span.text-ellipsis')].map((s) => [s.textContent, s.childNodes.length])));
  const plain = (texts) => texts.map((t) => [[t, 1], [t, 1]]);
  try {
    await list.goto(LIST_URL);
    const before = await list.locator('#list div[title]').evaluateAll((els) => els.map((e) => e.title));
    await expect(list.locator('a[href$="/r1"] .b64d')).toHaveCount(2);

    await row.click();
    await expect(toggle).not.toBeChecked();
    await expect(list.locator('#list .b64d')).toHaveCount(0);
    expect(await titles()).toEqual(plain(before));

    await row.click();
    await expect(toggle).toBeChecked();
    await expect(list.locator('a[href$="/r1"] .b64d')).toHaveCount(2);

    // 프레임워크가 행을 재사용해, 들고 있던 텍스트 노드의 내용만 바꾸는 경우
    await list.locator('#next-reuse').click();
    await expect.poll(async () => (await titles()).map((t) => t.map(([text]) => text))).toEqual(
      ['재사용 재사용된 행', '바뀐 평범한 제목', 'C 다시', '넷째', '다섯째', '여섯째'].map((t) => [t, t]),
    );
  } finally {
    await popup.evaluate(() => chrome.storage.sync.clear());
    await list.close();
    await popup.close();
  }
});

test.describe('사용자 차단·메모', () => {
  /** @type {import('@playwright/test').Page} */
  let page;
  /** @type {import('@playwright/test').Page} */
  let popup;

  /** 댓글 자신의 닉네임(답글의 닉네임은 뒤에 나온다) */
  const nickname = (id) => page.locator(`#${id} a.contents[href^="/u/"] span`).first();
  /** 팝업의 탭을 연다('decode' 디코딩, 'users' 메모·차단). 이 묶음의 테스트는 메모·차단 탭에서 시작한다. */
  const openTab = (name) => popup.locator(`#tab-${name}`).click();
  /** 팝업의 스위치를 누른다. */
  const toggle = (key) => popup.locator('label.row', { has: popup.locator(`[data-key="${key}"]`) }).click();
  const menuOf = (p) => p.locator('.b64d-menu');
  /** 댓글 닉네임을 우클릭해 나온 메뉴에서 차단한다. */
  async function blockComment(id) {
    await nickname(id).click({ button: 'right' });
    await menuOf(page).locator('[data-action="block"]').click();
  }
  /** 지금 보이는 안내 문구의 스타일. 글 목록의 문구는 행이 아니라 제목 요소에 있고, 한 행에 데스크톱·모바일 제목이 함께 있다. */
  const labelStyle = (locator) =>
    locator.evaluate((el) => {
      const holder = [...el.querySelectorAll('[data-b64d-blocked="title"]')].find((t) => t.getClientRects().length > 0) ?? el;
      const { content, visibility, color } = getComputedStyle(holder, '::before');
      return { content: visibility === 'visible' ? content : 'hidden', color };
    });
  const label = async (locator) => (await labelStyle(locator)).content;
  /** 자리는 남고 안내 문구만 보이는지. 닉네임·제목·내용은 하나도 보이지 않아야 한다. */
  async function expectCovered(locator) {
    // 글 목록의 행은 키보드로 고르지 못하게 행 자체도 visibility로 숨기므로, toBeVisible 대신 자리가 있는지 본다
    await expect.poll(() => locator.evaluate((el) => el.getBoundingClientRect().height)).toBeGreaterThan(0);
    await expect.poll(() => label(locator)).toMatch(/^"차단한 사용자의 (글|댓글)"$/);
    await expect(locator.locator(':visible')).toHaveCount(0);
  }
  /** 두 색([r, g, b])의 WCAG 명암비. 반투명한 색은 배경에 섞어 계산한다. */
  function contrast([r, g, b, alpha = 1], background) {
    const luminance = (rgb) => {
      const [x, y, z] = rgb.map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * x + 0.7152 * y + 0.0722 * z;
    };
    const mixed = [r, g, b].map((v, i) => v * alpha + background[i] * (1 - alpha));
    const [hi, lo] = [luminance(mixed), luminance(background)].sort((p, q) => q - p);
    return (hi + 0.05) / (lo + 0.05);
  }
  async function expectOpen(locator) {
    await expect(locator).toBeVisible();
    await expect.poll(() => label(locator)).toBe('none');
  }
  /** 우클릭했을 때 브라우저 메뉴를 막는지 */
  const prevented = (locator) => locator.evaluate((el) =>
    !el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })));

  test.beforeEach(async () => {
    popup = await context.newPage();
    await popup.goto(`chrome-extension://${await getExtensionId()}/${MANIFEST.action.default_popup}#users`);
    page = await context.newPage();
    await page.goto(POST_URL);
    await expect(page.locator('html')).toHaveAttribute('data-b64d', 'on');
  });

  test.afterEach(async () => {
    // 다음 테스트에 차단·설정이 남지 않게 한다
    await popup.evaluate(() => chrome.storage.sync.clear());
    await page.close();
    await popup.close();
  });

  test('댓글 닉네임을 우클릭하면 차단 버튼이 나오고, 닫으면 차단하지 않으며 댓글 행 클릭으로 퍼지지 않는다', async () => {
    // 닉네임 옆에는 아무것도 덧붙이지 않는다
    await expect(page.locator('#row-text .flex.min-h-6')).not.toContainText('차단');

    await nickname('comment-90001').click({ button: 'right' });
    await expect(menuOf(page)).toContainText('가짜닉네임1');
    await expect(menuOf(page).locator('[data-action="block"]')).toHaveText('사용자 차단');
    await page.keyboard.press('Escape');
    await expect(menuOf(page)).toHaveCount(0);
    await expectOpen(page.locator('#row-text'));
    await expect(page.locator('#row-text')).toHaveAttribute('data-row-clicks', '0');
    await expect(popup.locator('#blocked li')).toHaveCount(0);
    await expect(popup.locator('#users-hint')).toBeVisible();

    // 답글의 닉네임은 답글 쓴 사람으로 나온다
    await nickname('comment-90006').click({ button: 'right' });
    await expect(menuOf(page)).toHaveCount(1);
    await expect(menuOf(page)).toContainText('가짜닉네임6');
    await page.keyboard.press('Escape');

    // 댓글 내용의 우클릭은 브라우저 메뉴 그대로
    expect(await prevented(page.locator('#c-text'))).toBe(false);
  });

  /** 브라우저 메뉴가 열릴 우클릭의 대상을 기록하기 시작한다. 돌려주는 함수는 그동안의 기록을 꺼낸다. */
  async function recordNative() {
    // 확장이 막지 않은 우클릭만 여기까지 온다. 실제 브라우저 메뉴가 떠서 테스트를 멈추지 않게 기록만 하고 막는다.
    await page.evaluate(() => {
      window.nativeMenus = [];
      window.addEventListener('contextmenu', (e) => {
        const target = e.target.closest('a')?.getAttribute('href') ?? e.target.className;
        window.nativeMenus.push(e.defaultPrevented ? 'prevented' : target);
        e.preventDefault();
      });
    });
    return () => page.evaluate(() => window.nativeMenus.splice(0));
  }

  test('닉네임을 한 번 더 우클릭하면 메뉴가 닫히고 브라우저 메뉴가 닉네임에서 열린다', async () => {
    const native = await recordNative();
    const rightClick = (x, y) => page.mouse.click(x, y, { button: 'right' });
    const menu = menuOf(page);
    const nick = nickname('comment-90001');
    await nick.scrollIntoViewIfNeeded();
    const box = await nick.boundingBox();
    const [x, y] = [box.x + 5, box.y + box.height / 2];

    // 같은 자리, 메뉴 위로 조금 움직인 자리, 메뉴 밖의 같은 닉네임
    for (const [dx, dy] of [[0, 0], [8, 4], [-3, 0]]) {
      await rightClick(x, y);
      await expect(menu).toHaveCount(1);
      expect(await native()).toEqual([]);
      await rightClick(x + dx, y + dy);
      await expect(menu).toHaveCount(0);
      expect(await native()).toEqual(['/u/fake_user_01']);
    }

    // 다른 닉네임을 우클릭하면 그 사람의 메뉴로 바뀐다
    await rightClick(x, y);
    await nickname('comment-90006').click({ button: 'right' });
    await expect(menu).toHaveCount(1);
    await expect(menu).toContainText('가짜닉네임6');
    expect(await native()).toEqual([]);
    // 닫은 뒤에는 다시 첫 번째 우클릭이다
    await page.keyboard.press('Escape');
    await nickname('comment-90006').click({ button: 'right' });
    await expect(menu).toHaveCount(1);
    expect(await native()).toEqual([]);

    // 메모를 적는 중에는 입력 칸에서 브라우저 메뉴가 열리고 메모 창은 남는다
    await menu.locator('[data-action="memo"]').click();
    await menu.locator('.b64d-menu-input').fill('쓰던 메모');
    await menu.locator('.b64d-menu-input').click({ button: 'right' });
    expect(await native()).toEqual(['b64d-menu-input']);
    await expect(menu.locator('.b64d-menu-input')).toHaveValue('쓰던 메모');
    await page.keyboard.press('Escape');

    // Shift를 누르면 처음부터 브라우저 메뉴
    await nick.click({ button: 'right', modifiers: ['Shift'] });
    await expect(menu).toHaveCount(0);
    expect(await native()).toEqual(['/u/fake_user_01']);
  });

  test('메뉴가 다른 닉네임을 덮고 있어도 메뉴 위의 우클릭은 두 번째 우클릭이다', async () => {
    const native = await recordNative();
    await nickname('comment-90001').click({ button: 'right' });
    const box = await menuOf(page).boundingBox();
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await nickname('comment-90006').evaluate((el, [left, top]) => {
      Object.assign(el.style, { position: 'fixed', left: `${left - 10}px`, top: `${top - 10}px` });
    }, [x, y]);
    await page.mouse.click(x, y, { button: 'right' });
    await expect(menuOf(page)).toHaveCount(0);
    expect(await native()).toEqual(['/u/fake_user_06']);
  });

  test('메뉴가 열린 동안 페이지가 닉네임 요소를 바꿔도 같은 사람인지로 판단한다', async () => {
    const native = await recordNative();
    const link = () => page.locator('#comment-90001 a.contents[href^="/u/"]', { hasText: /./ }).first();
    const besideMenu = { button: 'right', position: { x: 1, y: 1 } };

    // 새 요소로 바뀐 같은 사람: 두 번째 우클릭
    await nickname('comment-90001').click({ button: 'right' });
    await link().evaluate((el) => el.replaceWith(el.cloneNode(true)));
    await nickname('comment-90001').click(besideMenu);
    await expect(menuOf(page)).toHaveCount(0);
    expect(await native()).toEqual(['/u/fake_user_01']);

    // 같은 요소가 다른 사람으로 바뀌면 그 사람의 첫 번째 우클릭
    await nickname('comment-90001').click({ button: 'right' });
    await link().evaluate((el) => {
      el.setAttribute('href', '/u/fake_user_77');
      el.querySelector('span').textContent = '가짜닉네임77';
    });
    await nickname('comment-90001').click(besideMenu);
    await expect(menuOf(page)).toContainText('가짜닉네임77');
    expect(await native()).toEqual([]);
  });

  test('키보드로 연 우클릭 메뉴도 두 번째에는 브라우저 메뉴이고, 끊긴 우클릭이 다음 메뉴를 막지 않는다', async () => {
    const native = await recordNative();
    const menu = menuOf(page);
    // 메뉴 키는 pointerdown 없이 초점이 있는 요소에 contextmenu를 보낸다
    const menuKey = (locator) => locator.evaluate((el) =>
      el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })));

    await menuKey(nickname('comment-90001'));
    await expect(menu).toHaveCount(1);
    await menuKey(menu.locator('button').first());
    await expect(menu).toHaveCount(0);
    expect(await native()).toHaveLength(1);

    await menuKey(nickname('comment-90001'));
    await expect(menu).toHaveCount(1);
    await menuKey(nickname('comment-90001'));
    await expect(menu).toHaveCount(0);
    expect(await native()).toEqual(['/u/fake_user_01']);

    // Windows에서 메뉴 위를 누른 채 창 밖으로 나가 놓으면 contextmenu가 오지 않는다
    await nickname('comment-90001').click({ button: 'right' });
    await menu.evaluate((el) => el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 2 })));
    await expect(menu).toHaveCount(0);
    await page.keyboard.press('Tab');
    await menuKey(nickname('comment-90006'));
    await expect(menu).toContainText('가짜닉네임6');
  });

  test('차단하면 그 사람의 댓글이 가려지고 다른 사람의 답글은 남으며, 풀린 다른 댓글은 그대로다', async () => {
    await page.locator('#c-url .b64d-toggle').click(); // 차단해도 카드 상태가 초기화되지 않아야 한다
    await blockComment('comment-90001');
    await expectCovered(page.locator('#row-text'));
    await expect(page.locator('#comment-90001 > div > a[href="/u/fake_user_01"]')).toBeHidden();
    await expectOpen(page.locator('#row-reply'));
    await expect(page.locator('#c-reply .b64d')).toHaveAttribute('data-b64d-decoded', '답글입니다');
    await expectOpen(page.locator('#row-url'));
    await expect(page.locator('#c-url .b64d-card')).toHaveAttribute('data-b64d-showing', 'original');
    // 새로고침해도 유지된다
    await page.reload();
    await expectCovered(page.locator('#row-text'));
    await expectOpen(page.locator('#row-reply'));
  });

  test('게시물 작성자의 닉네임을 우클릭해도 차단할 수 있다', async () => {
    await page.evaluate(() => {
      const div = document.createElement('div');
      div.innerHTML = '<span><a href="/u/fake_author"><img alt=""></a></span><span><a id="author" href="/u/fake_author">가짜글쓴이</a></span>';
      document.querySelector('#post-article header').append(div);
    });
    await page.locator('#author').click({ button: 'right' });
    await expect(page.locator('#post-article header')).not.toContainText('차단');
    await menuOf(page).locator('[data-action="block"]').click();
    await expect(popup.locator('#blocked li')).toContainText(['가짜글쓴이']);
    await expect(popup.locator('#blocked li .desc')).toHaveText('fake_author'); // 닉네임이 아니라 ID로 저장한다
  });

  test('답글만 차단하면 부모 댓글은 남고, 나중에 불러온 댓글도 가려진다', async () => {
    await blockComment('comment-90006');
    await expectCovered(page.locator('#row-reply'));
    await expectOpen(page.locator('#row-text'));
    // 글자가 없는 코네콘 댓글도 차단된다
    await blockComment('comment-90004');
    await expect(page.locator('#c-kcon')).toBeHidden();

    await blockComment('comment-90005');
    await page.evaluate(() => {
      const c = document.getElementById('comment-90005').cloneNode(true);
      c.id = 'comment-90007';
      for (const el of c.querySelectorAll('*')) {
        for (const a of [...el.attributes]) if (a.name.startsWith('data-b64d')) el.removeAttribute(a.name);
      }
      c.querySelector('#c-edited').id = 'c-late';
      document.getElementById('comment-list').append(c);
    });
    await expect(page.locator('#c-late')).toBeHidden();
  });

  test('글 목록에서 닉네임이 같은 글이 가려지고, 행이 재사용되면 다시 판단한다', async () => {
    await blockComment('comment-90001');
    await expectCovered(page.locator('#row-text'));
    const list = await context.newPage();
    try {
      for (const width of [1200, 500]) { // 데스크톱·모바일 행
        await list.setViewportSize({ width, height: 800 });
        await list.goto(LIST_URL);
        await expectCovered(list.locator('a[href$="/r6"]'));
        await expect(list.locator('a[data-b64d-blocked]')).toHaveCount(1);
      }
      // 프레임워크가 행을 재사용해 작성자 글자만 바꾸는 경우
      const setAuthor = (row, name) =>
        list.evaluate(([r, n]) => {
          for (const s of document.querySelectorAll(`a[href$="/${r}"] span.align-middle`)) s.firstChild.data = n;
        }, [row, name]);
      await setAuthor('r6', '다른 사람');
      await expectOpen(list.locator('a[href$="/r6"]'));
      await setAuthor('r2', '가짜닉네임1');
      await expectCovered(list.locator('a[href$="/r2"]'));
    } finally {
      await list.close();
    }
  });

  test('팝업에서 해제하면 열린 탭에 바로 돌아오고, 자동 디코딩을 꺼도 차단은 유지된다', async () => {
    await blockComment('comment-90001');
    await blockComment('comment-90002');
    await expect(popup.locator('#blocked li')).toHaveCount(2);
    await expect(popup.locator('#blocked-empty')).toBeHidden();

    await popup.bringToFront(); // 뒤에 있는 탭은 화면 갱신이 느려 클릭이 늦어진다
    await openTab('decode');
    await popup.locator('label.main-toggle').click(); // 자동 디코딩 끄기
    await openTab('users');
    await expect(page.locator('.b64d')).toHaveCount(0);
    await expectCovered(page.locator('#row-text'));

    await popup.locator('#blocked li', { hasText: 'fake_user_01' }).locator('button').click();
    await expectOpen(page.locator('#row-text'));
    await expectCovered(page.locator('#row-url'));
    await expect(popup.locator('#blocked li')).toHaveCount(1);
  });

  test('글 목록의 작성자 이름을 우클릭하면 차단 버튼이 나오고, 누르면 그 닉네임의 글과 댓글이 가려진다', async () => {
    const list = await context.newPage();
    try {
      await list.goto(LIST_URL);
      const row = list.locator('a[href$="/r6"]');
      const author = row.locator('span.align-middle:visible');
      const menu = menuOf(list);
      await expect(list.locator('html')).toHaveAttribute('data-b64d', 'on');

      // 제목 등 다른 곳의 우클릭은 브라우저 메뉴 그대로
      expect(await prevented(row.locator('span.text-ellipsis').first())).toBe(false);
      await expect(menu).toHaveCount(0);

      // Esc나 바깥 클릭으로 닫힌다
      await author.click({ button: 'right' });
      await expect(menu).toBeVisible();
      await expect(menu).toContainText('가짜닉네임1');
      await expect(menu.locator('[data-action="block"]')).toContainText('닉네임 차단'); // 목록에서는 ID를 몰라 범위가 다르다
      await list.keyboard.press('Escape');
      await expect(menu).toHaveCount(0);
      await author.click({ button: 'right' });
      await list.mouse.click(2, 2);
      await expect(menu).toHaveCount(0);

      // 다른 이름을 우클릭하면 메뉴가 하나만 남는다
      await author.click({ button: 'right' });
      await list.locator('a[href$="/r2"] span.align-middle:visible').click({ button: 'right' });
      await expect(menu).toHaveCount(1);
      await expect(menu).toContainText('작성자2');
      await list.keyboard.press('Escape');
      await author.click({ button: 'right' });
      await menu.locator('[data-action="block"]').click();
      await expectCovered(row);
      await expect(menu).toHaveCount(0);
      await expectOpen(list.locator('a[href$="/r2"]'));
      expect(list.url()).toBe(LIST_URL); // 글로 이동하지 않는다

      // 모바일 행도 같다
      await list.setViewportSize({ width: 500, height: 800 });
      await list.locator('a[href$="/r3"] span.align-middle:visible').click({ button: 'right' });
      await menu.locator('[data-action="block"]').click();
      await expectCovered(list.locator('a[href$="/r3"]'));

      // 열려 있던 게시물의 댓글도 닉네임으로 가린다
      await expectCovered(page.locator('#row-text'));
      await expectOpen(page.locator('#row-reply'));

      // 팝업에서 해제하면 돌아온다
      await popup.bringToFront();
      const item = popup.locator('#blocked li', { hasText: '가짜닉네임1' });
      await expect(item.locator('.desc')).toHaveText('닉네임으로 차단');
      await item.locator('button').click();
      await expectOpen(row);
      await expectOpen(page.locator('#row-text'));
    } finally {
      await list.close();
    }
  });

  /** 닉네임을 우클릭해 메모를 적고 저장을 누른다. */
  async function submitMemo(p, name, text) {
    await name.click({ button: 'right' });
    await menuOf(p).locator('[data-action="memo"]').click();
    await expect(menuOf(p).locator('.b64d-menu-input')).toBeFocused();
    await menuOf(p).locator('.b64d-menu-input').fill(text);
    await p.keyboard.press('Enter');
  }
  /** 메모를 적어 저장한다. 저장되면 메뉴가 닫힌다. */
  async function writeMemo(p, name, text) {
    await submitMemo(p, name, text);
    await expect(menuOf(p)).toHaveCount(0);
  }

  test('메모를 적으면 닉네임 옆에 보이고, 고치거나 비워서 지울 수 있다', async () => {
    // 페이지의 단축키가 메모 입력에 반응하지 않아야 한다
    await page.evaluate(() => {
      window.__keys = 0;
      document.addEventListener('keydown', () => window.__keys++);
    });
    const link = page.locator('#row-text a.contents');
    await writeMemo(page, nickname('comment-90001'), '번역 잘하는 분');
    await expect(link).toHaveAttribute('data-b64d-memo', '번역 잘하는 분');
    expect(await link.evaluate((a) => getComputedStyle(a, '::after').content)).toBe('"번역 잘하는 분"');
    await expect(link).toHaveText('가짜닉네임1'); // 페이지 글자는 바꾸지 않는다
    await expect(page.locator('[data-b64d-memo]')).toHaveCount(1);
    await expect(page.locator('#row-text')).toHaveAttribute('data-row-clicks', '0');
    expect(await page.evaluate(() => window.__keys)).toBe(0);
    await expect(popup.locator('#memos li')).toContainText(['번역 잘하는 분']);

    await page.reload();
    await expect(link).toHaveAttribute('data-b64d-memo', '번역 잘하는 분');

    // 메뉴에 지금 메모가 보이고, 편집 칸에 채워져 있다. Esc는 저장하지 않는다.
    await nickname('comment-90001').click({ button: 'right' });
    await expect(menuOf(page)).toContainText('번역 잘하는 분');
    await menuOf(page).locator('[data-action="memo"]').click();
    await expect(menuOf(page).locator('.b64d-menu-input')).toHaveValue('번역 잘하는 분');
    await menuOf(page).locator('.b64d-menu-input').fill('버릴 내용');
    await page.keyboard.press('Escape');
    await expect(menuOf(page)).toHaveCount(0);
    await expect(link).toHaveAttribute('data-b64d-memo', '번역 잘하는 분');

    await writeMemo(page, nickname('comment-90001'), '');
    await expect(page.locator('[data-b64d-memo]')).toHaveCount(0);
    await expect(popup.locator('#memos li')).toHaveCount(0);
  });

  test('메모는 글 목록에도 보이고, 목록에서 고쳐도 항목이 늘지 않으며, 메모가 있어도 차단이 된다', async () => {
    await writeMemo(page, nickname('comment-90001'), '처음');
    const list = await context.newPage();
    try {
      await list.goto(LIST_URL);
      const author = list.locator('a[href$="/r6"] span.align-middle:visible');
      await expect(author).toHaveAttribute('data-b64d-memo', '처음');
      await writeMemo(list, author, '고침');
      await expect(author).toHaveAttribute('data-b64d-memo', '고침');
      await expect(page.locator('#row-text a.contents')).toHaveAttribute('data-b64d-memo', '고침');
      await expect(popup.locator('#memos li')).toHaveCount(1);

      // 처음부터 목록에서 적으면 닉네임으로 저장된다. 행이 재사용되면 남의 글에 메모가 남지 않는다.
      const other = list.locator('a[href$="/r2"] span.align-middle:visible');
      // 긴 메모도 행 높이를 늘리거나 작성자 칸 밖으로 넘치지 않는다
      const layout = () => other.evaluate((el) => {
        // 코네의 작성자 칸은 넘친 내용을 잘라 낸다(overflow-hidden). 그 안에 다 들어와야 메모가 잘리지 않는다.
        const cell = el.parentElement.closest('.overflow-hidden');
        return { height: el.closest('div[title]').offsetHeight, overflow: el.getBoundingClientRect().right > cell.getBoundingClientRect().right + 1 };
      });
      const before = await layout();
      await writeMemo(list, other, '아주 긴 메모를 적어도 목록의 모양이 그대로인지 확인합니다');
      await expect(other).toHaveAttribute('data-b64d-memo', /아주 긴/);
      expect(await layout()).toEqual({ height: before.height, overflow: false });
      // 메모가 칸 끝에서 잘리지 않고 줄임표로 줄어들며, 닉네임의 흐린 글자색을 물려받지 않는다. 전체는 마우스를 올리면 보인다.
      expect(await other.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
      expect(await other.evaluate((el) => getComputedStyle(el, '::after').color !== getComputedStyle(el).color)).toBe(true);
      await expect(other).toHaveAttribute('title', '아주 긴 메모를 적어도 목록의 모양이 그대로인지 확인합니다');
      // 짧은 메모는 줄어들지 않고 다 보인다
      await writeMemo(list, other, '네 글자');
      await expect(other).toHaveAttribute('data-b64d-memo', '네 글자');
      expect(await layout()).toEqual({ height: before.height, overflow: false });
      const memoWidth = () => other.evaluate((el) => parseFloat(getComputedStyle(el, '::after').width));
      const shown = await memoWidth();
      await other.evaluate((el) => { el.closest('div[title]').style.gridTemplateColumns = '4rem minmax(0, 1fr) 30rem'; });
      expect(shown).toBeCloseTo(await memoWidth(), 0);
      await other.evaluate((el) => { el.closest('div[title]').style.gridTemplateColumns = ''; });
      await writeMemo(list, other, '목록에서');
      await expect(other).toHaveAttribute('data-b64d-memo', '목록에서');
      await other.evaluate((el) => { el.firstChild.data = '다른 사람'; });
      await expect(other).not.toHaveAttribute('data-b64d-memo', /.*/);
      await expect(other).not.toHaveAttribute('title', /.*/);

      await author.click({ button: 'right' });
      await menuOf(list).locator('[data-action="block"]').click();
      await expectCovered(list.locator('a[href$="/r6"]'));
    } finally {
      await list.close();
    }
  });

  test('팝업에 누구에게 무엇을 적었고 누구를 차단했는지 목록으로 나오고, 메모와 차단은 끄는 설정 없이 늘 동작한다', async () => {
    await writeMemo(page, nickname('comment-90001'), '하나');
    await writeMemo(page, nickname('comment-90002'), '둘');
    await blockComment('comment-90001');
    await popup.bringToFront();
    await expect(popup.locator('#memos li .title')).toHaveText(['RkFLRQ', '가짜닉네임1']);
    await expect(popup.locator('#memos li .desc')).toHaveText(['둘', '하나']);
    await expect(popup.locator('#blocked li .title')).toHaveText(['가짜닉네임1']);
    await expect(popup.locator('#blocked li .desc')).toHaveText(['fake_user_01']);
    await popup.locator('#memos li', { hasText: '하나' }).locator('button').click();
    await expect(page.locator('[data-b64d-memo]')).toHaveCount(1);

    // 예전 버전에서 메모 보이기와 차단한 사용자 가리기를 꺼 두었어도, 자동 디코딩을 꺼도 동작한다
    await expect(popup.locator('[data-key="userMemo"], [data-key="blockUsers"]')).toHaveCount(0);
    await popup.evaluate(() => chrome.storage.sync.set({ userMemo: false, blockUsers: false }));
    await openTab('decode');
    await popup.locator('label.main-toggle').click();
    await expect(page.locator('html')).toHaveAttribute('data-b64d', 'off'); // 저장이 끝난 뒤 새로 고친다
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-b64d', 'off');
    await expect(page.locator('[data-b64d-memo]')).toHaveCount(1);
    await expectCovered(page.locator('#row-text'));
    await page.bringToFront();
    await nickname('comment-90002').click({ button: 'right' });
    await expect(menuOf(page).locator('button .b64d-menu-label')).toHaveText(['메모둘', '사용자 차단']);
  });

  /** action을 하고, 그때 나온 안내 창의 문구를 돌려준다. */
  async function alertFrom(action, from = page) {
    const messages = [];
    const onDialog = (dialog) => {
      messages.push(dialog.message());
      return dialog.accept();
    };
    from.on('dialog', onDialog);
    try {
      await action();
      await expect.poll(() => messages.length).toBe(1);
      return messages[0];
    } finally {
      from.off('dialog', onDialog);
    }
  }

  test('팝업은 탭으로 나뉘고, 목록이 길어도 Chrome 팝업의 최대 높이(600px)를 넘지 않는다', async () => {
    const size = () => popup.evaluate(() => [document.body.offsetWidth, document.body.offsetHeight]);
    const lists = popup.locator('.users');
    await expect(popup.locator('#users')).toBeVisible(); // 주소의 #users로 열었다
    await expect(popup.locator('#decode')).toBeHidden();
    // 둘 다 비어 있으면 안내는 한 번만 나오고, 미리 고를 수 있는 설정은 남는다
    await expect(lists.first()).toBeHidden();
    await expect(popup.locator('#users .desc:visible')).toHaveText(['코네에서 닉네임을 우클릭해 메모하거나 차단하세요']);
    await expect(popup.locator('#users .group-title:visible')).toHaveText(['백업']);
    await expect(popup.locator('label.row', { hasText: '차단 표시도 숨기기' })).toBeVisible();
    await popup.evaluate(() => {
      const items = {};
      for (let i = 0; i < 40; i++) {
        items[`memo:fake_${i}`] = { at: i, nick: `가짜${i}`, text: '메모' };
        items[`block:fake_${i}`] = { at: i, nick: `가짜${i}` };
      }
      return chrome.storage.sync.set(items);
    });
    await expect(popup.locator('#blocked li')).toHaveCount(40);
    await expect(popup.locator('#users .group-title:visible')).toHaveText(['메모 40', '차단 40', '백업']);
    await expect(popup.locator('#users-hint')).toBeHidden();
    expect(await size()).toEqual([360, 600]);
    for (const list of await lists.all()) {
      const [visible, all] = await list.evaluate((el) => [el.clientHeight, el.scrollHeight]);
      expect(visible).toBeGreaterThan(80); // 두 줄은 보인다
      expect(all).toBeGreaterThan(visible); // 목록 안에서 스크롤한다
    }
    const noTrace = await popup.locator('label.row', { hasText: '차단 표시도 숨기기' }).boundingBox();
    expect(noTrace.y + noTrace.height).toBeLessThanOrEqual(600);

    // 한쪽만 길면 짧거나 빈 쪽은 줄어들지 않는다
    const heights = () => popup.locator('#memos-group, #blocked-group').evaluateAll((els) => els.map((el) => [el.clientHeight, el.scrollHeight]));
    await popup.evaluate(() => chrome.storage.sync.remove(Array.from({ length: 38 }, (_, i) => `block:fake_${i}`)));
    await expect(popup.locator('#blocked li')).toHaveCount(2);
    await expect(popup.locator('#blocked li').nth(1)).toBeInViewport({ ratio: 1 });
    for (const [visible, all] of await heights()) expect(visible).toBe(all);
    await popup.evaluate(() => chrome.storage.sync.remove(['block:fake_38', 'block:fake_39']));
    await expect(popup.locator('#blocked-empty')).toBeInViewport({ ratio: 1 });
    await expect(popup.locator('#blocked-empty')).toHaveText('차단한 사용자가 없습니다');
    for (const [visible, all] of await heights()) expect(visible).toBe(all);
    expect(await size()).toEqual([360, 600]);

    await popup.bringToFront();
    await popup.locator('#tab-users').press('ArrowLeft');
    await expect(popup.locator('#tab-general')).toBeFocused();
    await expect(popup.locator('#general')).toBeVisible();
    expect((await size())[1]).toBeLessThanOrEqual(600);
    await popup.locator('#tab-general').press('ArrowLeft');
    await expect(popup.locator('#tab-decode')).toBeFocused();
    await expect(popup.locator('#tab-decode')).toHaveAttribute('aria-selected', 'true');
    await expect(popup.locator('#decode')).toBeVisible();
    await expect(popup.locator('#users')).toBeHidden();
    expect((await size())[1]).toBeLessThanOrEqual(600);
  });

  test('팝업: 두 목록의 길이가 많이 달라도 짧은 쪽이 찌그러지지 않는다', async () => {
    for (const [memos, blocks] of [[60, 4], [4, 60], [60, 2]]) {
      await popup.evaluate(async ([m, b]) => {
        await chrome.storage.sync.clear();
        const items = {};
        for (let i = 0; i < m; i++) items[`memo:fake_${i}`] = { at: i, nick: `가짜${i}`, text: '메모' };
        for (let i = 0; i < b; i++) items[`block:fake_${i}`] = { at: i, nick: `가짜${i}` };
        await chrome.storage.sync.set(items);
      }, [memos, blocks]);
      await expect(popup.locator('#memos li')).toHaveCount(memos);
      await expect(popup.locator('#blocked li')).toHaveCount(blocks);
      expect(await popup.evaluate(() => document.body.offsetHeight)).toBe(600);
      for (const name of ['memos', 'blocked']) expect((await popup.locator(`#${name}`).boundingBox()).height).toBeGreaterThan(60); // 두 줄은 보인다
      // 묶음의 내용이 묶음 밖으로 넘쳐 아래 묶음과 겹치지 않는다
      for (const group of await popup.locator('#users .group').all()) {
        const [visible, all] = await group.evaluate((el) => [el.clientHeight, el.scrollHeight]);
        expect(all).toBeLessThanOrEqual(visible);
      }
    }
    // 한 명뿐이면 빈자리를 남기지 않는다
    await popup.evaluate(async () => {
      await chrome.storage.sync.clear();
      await chrome.storage.sync.set({ 'memo:fake_1': { at: 1, nick: '가짜1', text: '메모' } });
    });
    await expect(popup.locator('#memos li')).toHaveCount(1);
    expect((await popup.locator('#memos-group').boundingBox()).height).toBeLessThan(100);
    const level = popup.locator('#blur-level');
    await openTab('decode');
    await expect(level).toHaveAccessibleName('흐림'); // 값(끔)이 이름에 섞이지 않는다
  });

  test('팝업은 마지막으로 연 탭을 다시 열고, 메모·차단 주소로 열면 그 탭을 연다', async () => {
    const base = popup.url().split('#')[0];
    const reopen = async (url) => { // 주소의 #만 바뀌면 다시 읽지 않는다
      await popup.goto('about:blank');
      await popup.goto(url);
    };
    await openTab('general');
    await reopen(base);
    await expect(popup.locator('#general')).toBeVisible();
    await popup.locator('#tab-general').press('ArrowLeft');
    await reopen(base);
    await expect(popup.locator('#decode')).toBeVisible();
    await reopen(`${base}#users`);
    await expect(popup.locator('#users')).toBeVisible();
    await reopen(base); // 주소로 연 탭은 기억하지 않는다
    await expect(popup.locator('#decode')).toBeVisible();
    await popup.evaluate(() => localStorage.setItem('tab', 'gone'));
    await reopen(base);
    await expect(popup.locator('#decode')).toBeVisible();
  });

  test('팝업: 기능을 끄면 딸린 설정은 흐려지지만, 외부에 접속한다는 안내는 흐려지지 않는다', async () => {
    await openTab('decode');
    const opacity = (selector) => popup.locator(selector).evaluate((el) => {
      let value = 1;
      for (let node = el; node; node = node.parentElement) value *= Number(getComputedStyle(node).opacity);
      return value;
    });
    const notices = ['#options .desc', '#preview-desc'];
    await popup.evaluate(() => chrome.storage.sync.set({ enabled: false, productLinks: false }));
    await expect(popup.locator('#preview')).toBeDisabled();
    for (const notice of notices) await expect.poll(() => opacity(notice)).toBe(1);
    for (const dimmed of ['[data-key="linkStatus"]', '#preview', '#blur-level', '#blur-level-value']) await expect.poll(() => opacity(dimmed)).toBe(0.5);
    await popup.evaluate(() => chrome.storage.sync.clear());
    await expect.poll(() => opacity('#preview')).toBe(1);
  });

  test('검색: 닉네임, 사용자 ID, 메모로 찾고, 찾은 줄에서 바로 지울 수 있다', async () => {
    const search = popup.locator('#search');
    const titles = (name) => popup.locator(`#${name} li .title`);
    await expect(search).toBeHidden(); // 찾을 것이 없으면 칸도 없다
    await popup.evaluate(() => chrome.storage.sync.set({
      'memo:fake_a': { nick: '가짜하나', text: 'Good 번역', at: 2 },
      'memo:fake_b': { nick: '가짜둘', text: '자료 정리', at: 1 },
      'block:fake_a': { nick: '가짜하나', at: 2 },
      'blocknick:가짜셋': { at: 1 },
    }));
    await expect(titles('memos')).toHaveText(['가짜하나', '가짜둘']);
    await search.fill(' good ');
    await expect(titles('memos')).toHaveText(['가짜하나']);
    await expect(popup.locator('#blocked')).toBeHidden();
    await expect(popup.locator('#blocked-empty')).toHaveText('검색 결과가 없습니다');
    await search.fill('FAKE_A');
    await expect(titles('blocked')).toHaveText(['가짜하나']);
    await search.fill('가짜'.normalize('NFD'));
    await expect(titles('memos')).toHaveCount(2);
    await search.fill('자료');
    await popup.bringToFront();
    await popup.locator('#memos li button').click();
    await expect(popup.locator('#memos-empty')).toHaveText('검색 결과가 없습니다');
    await search.fill('');
    await expect(titles('memos')).toHaveText(['가짜하나']);
    await expect(titles('blocked')).toHaveText(['가짜하나', '가짜셋']);

    // 찾던 중에 목록이 다 비면 안내를 보이고, 검색어를 지우는 동안 칸과 초점은 남긴다
    await search.fill('가짜');
    await popup.evaluate(() => chrome.storage.sync.clear());
    await expect(popup.locator('#users-hint')).toBeVisible();
    await search.fill('');
    await expect(search).toBeFocused();
  });

  test('키보드로 지우면 초점이 다음 줄로 가고, 다 지우면 탭으로 간다', async () => {
    await popup.evaluate(() => chrome.storage.sync.set({
      'memo:fake_a': { nick: '가짜하나', text: '하나', at: 3 },
      'memo:fake_b': { nick: '가짜둘', text: '둘', at: 2 },
      'memo:fake_c': { nick: '가짜셋', text: '셋', at: 1 },
    }));
    await popup.bringToFront();
    const button = (nick) => popup.getByRole('button', { name: `${nick} 삭제` });
    await button('가짜둘').focus();
    // 다른 줄이 늘어도 초점은 그 사람에게 남는다
    await popup.evaluate(() => chrome.storage.sync.set({ 'memo:fake_d': { nick: '가짜넷', text: '넷', at: 9 } }));
    await expect(popup.locator('#memos li')).toHaveCount(4);
    await expect(button('가짜둘')).toBeFocused();
    await popup.keyboard.press('Enter');
    await expect(button('가짜셋')).toBeFocused();
    await popup.keyboard.press('Enter');
    await expect(button('가짜하나')).toBeFocused();
    await popup.keyboard.press('Enter');
    await expect(button('가짜넷')).toBeFocused();
    await popup.keyboard.press('Enter');
    await expect(popup.locator('#memos li')).toHaveCount(0);
    await expect(popup.locator('#tab-users')).toBeFocused();
  });

  test('백업: 내보낸 파일을 탭에서 가져오면 돌아오고, 자리가 모자라면 하나도 바꾸지 않는다', async () => {
    const items = {
      'memo:fake_user_01': { nick: '가짜닉네임1', text: '되살릴 메모', color: '#79c0f1', at: 5 },
      'block:fake_b': { nick: '가짜둘', at: 6 },
    };
    const stored = () => popup.evaluate(() => chrome.storage.sync.get(null));
    await expect(popup.locator('#export')).toBeDisabled();
    await popup.evaluate((v) => chrome.storage.sync.set(v), items);
    await popup.bringToFront();
    const [download] = await Promise.all([popup.waitForEvent('download'), popup.locator('#export').click()]);
    expect(download.suggestedFilename()).toMatch(/^kone-helper-backup-\d{4}-\d{2}-\d{2}\.json$/);
    const file = { name: 'backup.json', mimeType: 'application/json', buffer: fs.readFileSync(await download.path()) };
    await popup.evaluate(() => chrome.storage.sync.clear());
    await expect(page.locator('[data-b64d-memo]')).toHaveCount(0);

    const [tab] = await Promise.all([context.waitForEvent('page'), popup.locator('#import').click()]);
    const status = tab.locator('#backup-status');
    await expect(status).toContainText('지금 있는 메모와 차단은 지워지지 않습니다');
    await expect(tab.locator('#users')).toBeVisible();
    const choose = async (f) => {
      const [chooser] = await Promise.all([tab.waitForEvent('filechooser'), tab.locator('#import').click()]);
      await chooser.setFiles(f);
    };
    await choose({ ...file, buffer: Buffer.from('{}') });
    await expect(status).toHaveText('가져오지 못했습니다. Kone Helper의 백업 파일이 아닙니다.');
    await choose(file);
    await expect(status).toHaveText('메모 1개, 차단 1개를 가져왔습니다');
    expect(await stored()).toEqual(items);
    await expect(page.locator('#row-text a.contents')).toHaveAttribute('data-b64d-memo', '되살릴 메모'); // 열린 코네 탭에도 바로 보인다
    await choose(file);
    await expect(status).toHaveText('메모 0개, 차단 0개를 가져왔습니다. 이미 있는 2개는 그대로 두었습니다');

    await popup.evaluate(async () => {
      await chrome.storage.sync.clear();
      const full = {};
      for (let i = 1; i < chrome.storage.sync.MAX_ITEMS; i++) full[`block:fake_full_${i}`] = { at: i, nick: '가짜' };
      await chrome.storage.sync.set(full); // 한 자리만 남긴다
    });
    await choose(file);
    await expect(status).toContainText('저장 공간이 모자라 하나도 가져오지 못했습니다');
    expect(Object.keys(await stored()).filter((k) => k in items)).toEqual([]);
    await tab.close();
  });

  test('저장 공간이 가득 차면 차단이나 메모를 지우라고 알린다', async () => {
    await popup.evaluate(() => {
      const items = {};
      for (let i = 0; i < chrome.storage.sync.MAX_ITEMS; i++) items[`block:fake_full_${i}`] = { at: i, nick: '가짜' };
      return chrome.storage.sync.set(items);
    });
    await page.bringToFront();
    const message = await alertFrom(() => submitMemo(page, nickname('comment-90001'), '가득'));
    expect(message).toContain('저장 공간이 가득 차서');
    expect(message).not.toContain('새로고침');
    await expect(page.locator('[data-b64d-memo]')).toHaveCount(0);
    // 적은 글은 남아 있어, 자리를 비우고 그대로 다시 저장할 수 있다
    await expect(menuOf(page).locator('.b64d-menu-input')).toHaveValue('가득');

    // 팝업에서 처음 바꾸는 설정도 저장되지 않는다. 알리고 스위치를 되돌린다.
    await popup.bringToFront();
    const popupMessage = await alertFrom(() => toggle('blockNoTrace'), popup);
    expect(popupMessage).toContain('저장 공간이 가득 차서');
    await expect(popup.locator('[data-key="blockNoTrace"]')).not.toBeChecked();

    await popup.evaluate(() => chrome.storage.sync.remove('block:fake_full_0'));
    await page.bringToFront();
    await menuOf(page).locator('button[type="submit"]').click();
    await expect(menuOf(page)).toHaveCount(0);
    await expect(page.locator('#row-text a.contents')).toHaveAttribute('data-b64d-memo', '가득');
  });

  test('자동 디코딩을 꺼도 댓글이나 행이 재사용되면 차단과 메모를 다시 판단한다', async () => {
    await blockComment('comment-90001');
    await writeMemo(page, nickname('comment-90002'), '둘');
    await popup.bringToFront();
    await openTab('decode');
    await popup.locator('label', { has: popup.locator('#enabled') }).click();
    await expect(page.locator('html')).toHaveAttribute('data-b64d', 'off');
    await page.bringToFront();

    // 닉네임 글자는 그대로이고 주소의 ID만 바뀐다
    const link = page.locator('#row-text a.contents');
    const setHref = (href) => link.evaluate((el, value) => el.setAttribute('href', value), href);
    await expectCovered(page.locator('#row-text'));
    await setHref('/u/fake_user_99');
    await expectOpen(page.locator('#row-text'));
    await setHref('/u/fake_user_01');
    await expectCovered(page.locator('#row-text'));

    // 가린 댓글이 지워져 닉네임 링크가 없어지면 더 가리지 않는다
    await link.evaluate((el) => el.replaceWith('삭제된 댓글'));
    await expectOpen(page.locator('#row-text'));

    // 가린 행의 제목 요소가 새로 그려져도 안내 문구가 남는다
    const list = await context.newPage();
    try {
      await list.goto(LIST_URL);
      const row = list.locator('a[href$="/r6"]');
      await expectCovered(row);
      await row.evaluate((el) => {
        for (const title of el.querySelectorAll('span.text-ellipsis')) {
          const next = document.createElement('span');
          next.className = title.className;
          next.textContent = '새 제목';
          title.replaceWith(next);
        }
      });
      await expectCovered(row);
    } finally {
      await list.close();
    }
  });

  test('화면을 옮기면 메뉴가 닫히고, 다른 탭에서 차단하면 그 댓글의 원문 말풍선도 닫힌다', async () => {
    await page.evaluate(() => history.pushState({}, '', '#next'));
    await nickname('comment-90001').click({ button: 'right' });
    await expect(menuOf(page)).toBeVisible();
    await page.evaluate(() => history.back());
    await expect(menuOf(page)).toHaveCount(0);

    await page.locator('#c-text .b64d-text').first().click();
    await expect(page.locator('.b64d-pop')).toBeVisible();
    // 메뉴에서 누른 Esc는 메뉴만 닫는다
    await nickname('comment-90002').click({ button: 'right' });
    await page.keyboard.press('Escape');
    await expect(menuOf(page)).toHaveCount(0);
    await expect(page.locator('.b64d-pop')).toBeVisible();
    await popup.evaluate(() => chrome.storage.sync.set({ 'blocknick:가짜닉네임1': { at: 1 } }));
    await expectCovered(page.locator('#row-text'));
    await expect(page.locator('.b64d-pop')).toHaveCount(0);
  });

  test('원문 말풍선을 연 채로 글이나 댓글이 사라지면 말풍선도 닫힌다', async () => {
    for (const [target, removed] of [['#c-text', '#comment-90001'], ['#p-ko', '#post-article']]) {
      await page.locator(`${target} .b64d-text`).first().click();
      await expect(page.locator('.b64d-pop')).toBeVisible();
      await page.locator(removed).evaluate((el) => el.remove());
      await expect(page.locator('.b64d-pop')).toHaveCount(0);
    }
  });

  test('팝업: 다른 곳에서 바꾼 설정이 바로 보이고, 목록을 다 읽기 전에 누른 스위치도 저장된다', async () => {
    const area = popup.locator('input[data-key="areaTitle"]');
    await expect(area).toBeChecked();
    await popup.evaluate(() => chrome.storage.sync.set({ areaTitle: false, autoRefresh: false }));
    await expect(area).not.toBeChecked();
    await expect(popup.locator('#refresh-seconds')).toHaveValue('0');
    await expect(popup.locator('[data-key="refreshIndicator"]')).toBeDisabled();

    // 설정은 바로, 그다음에 읽는 차단 목록과 메모는 늦게 오게 한다
    await popup.addInitScript(() => {
      const get = chrome.storage.sync.get.bind(chrome.storage.sync);
      let calls = 0;
      chrome.storage.sync.get = (...args) => (++calls === 1 ? get(...args) : new Promise((resolve) => setTimeout(() => resolve(get(...args)), 1500)));
    });
    await popup.reload();
    await expect(popup.locator('#enabled')).toBeChecked();
    await openTab('decode');
    await popup.locator('label.main-toggle').click();
    await expect(page.locator('html')).toHaveAttribute('data-b64d', 'off');
    await expect(popup.locator('#enabled')).not.toBeChecked();
  });

  test('메모마다 색을 고르거나 색상 코드로 적을 수 있고, 기본 색으로 되돌릴 수 있다', async () => {
    const menu = menuOf(page);
    const link = page.locator('#row-text a.contents');
    const preview = menu.locator('.b64d-menu-preview');
    const colors = (locator, pseudo) =>
      locator.evaluate((el, p) => {
        const { backgroundColor, color } = getComputedStyle(el, p);
        return [backgroundColor, color];
      }, pseudo);
    const edit = async () => {
      await nickname('comment-90001').click({ button: 'right' });
      await menu.locator('[data-action="memo"]').click();
    };
    const save = async () => {
      await menu.locator('button[type="submit"]').click();
      await expect(menu).toHaveCount(0);
    };

    await edit();
    await expect(preview).toBeHidden();
    await menu.locator('.b64d-menu-input').fill('색깔');
    await expect(preview).toHaveText('색깔');
    const basic = await colors(preview);
    await menu.getByRole('button', { name: '빨강' }).click();
    await expect(menu.getByRole('button', { name: '빨강' })).toHaveAttribute('aria-pressed', 'true');
    await expect(menu.locator('.b64d-menu-hex')).toHaveValue('cc272e');
    expect((await colors(preview))[0]).toBe('rgb(204, 39, 46)');
    await save();
    await expect(link).toHaveAttribute('data-b64d-memo', '색깔');
    await expect.poll(async () => (await colors(link, '::after'))[0]).toBe('rgb(204, 39, 46)');
    await expect(popup.locator('#memos .dot')).toHaveCSS('background-color', 'rgb(204, 39, 46)');

    // 색상 코드: 세 자리도 되고, 잘못 적으면 저장하지 않는다
    await edit();
    await expect(menu.getByRole('button', { name: '빨강' })).toHaveAttribute('aria-pressed', 'true');
    await menu.locator('.b64d-menu-hex').fill('zzz');
    await menu.locator('button[type="submit"]').click();
    await expect(menu).toBeVisible();
    await menu.locator('.b64d-menu-hex').fill('#003');
    await save();
    await expect.poll(() => colors(link, '::after')).toEqual(['rgb(0, 0, 51)', 'rgb(255, 255, 255)']);

    // 기본 색으로 되돌리면 페이지의 요소에 남기는 것이 없다
    await edit();
    await menu.getByRole('button', { name: '기본 색' }).click();
    await expect(menu.getByRole('button', { name: '기본 색' })).toHaveAttribute('aria-pressed', 'true');
    await expect(menu.locator('.b64d-menu-hex')).toHaveValue('');
    await save();
    await expect.poll(() => colors(link, '::after')).toEqual(basic);
    expect(await link.getAttribute('style')).toBeNull();
    await expect(popup.locator('#memos .dot')).toHaveCount(0);

    // 메모를 지우면 고른 색도 함께 없어진다
    await edit();
    await menu.getByRole('button', { name: '하늘' }).click();
    await save();
    await expect(link).toHaveAttribute('style', /--b64d-memo-bg/);
    await popup.bringToFront();
    await popup.locator('#memos li button').click();
    await expect(link).not.toHaveAttribute('data-b64d-memo', /.*/);
    expect(await link.getAttribute('style')).toBeNull();
  });

  test('메모를 적는 동안 다른 탭에서 같은 사람의 메모가 생기면 그 메모를 고친다', async () => {
    const list = await context.newPage();
    try {
      await list.goto(LIST_URL);
      const author = list.locator('a[href$="/r6"] span.align-middle:visible');
      await author.click({ button: 'right' });
      await menuOf(list).locator('[data-action="memo"]').click();
      await menuOf(list).locator('.b64d-menu-input').fill('목록에서');
      await popup.evaluate(() => chrome.storage.sync.set({ 'memo:fake_user_01': { nick: '가짜닉네임1', text: '댓글에서', at: 1 } }));
      await expect(author).toHaveAttribute('data-b64d-memo', '댓글에서');
      await menuOf(list).locator('button[type="submit"]').click();
      await expect(author).toHaveAttribute('data-b64d-memo', '목록에서');
      await expect(popup.locator('#memos li')).toHaveCount(1);
    } finally {
      await list.close();
    }
  });

  test('확장이 갱신된 뒤 새로고침하지 않은 페이지에서는 새로고침하라고 알리고, 새로고침하면 저장된다', async () => {
    const id = await getExtensionId();
    const manager = await context.newPage();
    try {
      await manager.goto('chrome://extensions/');
      await manager.evaluate(async (extId) => {
        await chrome.developerPrivate.updateProfileConfiguration({ inDeveloperMode: true });
        await chrome.developerPrivate.reload(extId, { failQuietly: true });
      }, id);
      // 확장이 갱신되면 열려 있던 팝업 페이지는 닫힌다. afterEach가 쓸 팝업을 다시 연다.
      await popup.close();
      popup = await context.newPage();
      // 서비스 워커까지 다시 등록될 때까지는 확장 페이지가 잠깐 막힌다
      await expect(async () => {
        await popup.goto(`chrome-extension://${id}/${MANIFEST.action.default_popup}`);
      }).toPass({ timeout: 10_000 });
      await page.bringToFront();

      const message = await alertFrom(() => submitMemo(page, nickname('comment-90001'), '갱신 뒤'));
      expect(message).toContain('업데이트되어');
      expect(message).toContain('페이지를 새로고침');
      expect(message).not.toContain('저장 공간');

      await page.reload();
      await expect(page.locator('html')).toHaveAttribute('data-b64d', 'on');
      await writeMemo(page, nickname('comment-90001'), '새로고침 뒤');
      await expect(page.locator('#row-text a.contents')).toHaveAttribute('data-b64d-memo', '새로고침 뒤');
    } finally {
      await manager.close();
    }
  });

  test('글 목록의 안내 문구는 다른 글의 제목과 같은 자리에서 시작하고 행 높이도 같다', async () => {
    const list = await context.newPage();
    /** 행에서 지금 보이는 레이아웃의 제목 요소의 왼쪽 끝과 줄의 가운데, 행 높이(모두 행 기준) */
    const place = (id) =>
      list.locator(`a[href$="/${id}"]`).evaluate((row) => {
        const box = row.getBoundingClientRect();
        const title = [...row.querySelectorAll('span.text-ellipsis')].find((el) => el.getClientRects().length > 0).getBoundingClientRect();
        return { left: title.left - box.left, middle: (title.top + title.bottom) / 2 - box.top, height: box.height };
      });
    try {
      await blockComment('comment-90001');
      await list.goto(LIST_URL);
      const row = list.locator('a[href$="/r6"]');
      for (const width of [1200, 500]) {
        await list.setViewportSize({ width, height: 800 });
        await expectCovered(row);
        const normal = await place('r2');
        const covered = await place('r6');
        expect(covered.left).toBeCloseTo(normal.left, 0);
        expect(covered.middle).toBeCloseTo(normal.middle, 0);
        if (width === 1200) expect(covered.height).toBeCloseTo(normal.height, 0);
        else expect(covered.height).toBeLessThan(normal.height); // 모바일은 제목 아래의 작성자 줄이 없다

        // 제목 앞에 서브 이름·아이콘이 있거나(s/all, 이미지 글) 제목이 길어도 자리와 높이가 같다
        await row.evaluate((el) => {
          for (const title of el.querySelectorAll('span.text-ellipsis')) {
            if (!title.previousElementSibling) title.insertAdjacentHTML('beforebegin', '<button>서브 이름</button><span><svg width="20" height="20"></svg></span>');
            title.firstChild.data = '긴 제목 '.repeat(80);
          }
        });
        await expectCovered(row);
        expect(await place('r6')).toEqual({ left: covered.left, middle: covered.middle, height: covered.height });
      }
    } finally {
      await list.close();
    }
  });

  test('가린 글은 키보드로도 고르거나 열 수 없고, 차단을 풀면 다시 고를 수 있다', async () => {
    const list = await context.newPage();
    try {
      await blockComment('comment-90001');
      await list.goto(LIST_URL);
      await list.bringToFront();
      const row = list.locator('a[href$="/r6"]');
      /** 바로 앞의 글에서 Tab을 눌러 고른 링크 */
      const next = async () => {
        await list.locator('a[href$="/r5"]').focus();
        await list.keyboard.press('Tab');
        return list.evaluate(() => document.activeElement.getAttribute('href'));
      };
      for (const kind of ['row', 'post']) {
        if (kind === 'post') {
          // 제목을 찾지 못한 행: 행 전체를 문구로 바꾼다
          await row.evaluate((a) => {
            for (const s of a.querySelectorAll('span.text-ellipsis')) s.classList.remove('text-ellipsis');
            for (const s of a.querySelectorAll('span.align-middle')) s.firstChild.data = '가짜닉네임1';
          });
        }
        await expect(row).toHaveAttribute('data-b64d-blocked', kind);
        await expectCovered(row);
        expect(await next()).toBe('/s/somisoft/h1');
        await row.evaluate((a) => a.focus());
        expect(await list.evaluate(() => document.activeElement.getAttribute('href'))).not.toBe('/s/somisoft/r6');
      }

      await popup.evaluate(() => chrome.storage.sync.clear());
      await expectOpen(row);
      expect(await next()).toBe('/s/somisoft/r6');

      // 고른 상태에서 차단되어도 Enter로 열리지 않는다
      await page.bringToFront();
      await blockComment('comment-90001');
      await list.bringToFront();
      await expectCovered(row);
      await list.keyboard.press('Enter');
      await list.waitForTimeout(300);
      expect(list.url()).toBe(LIST_URL);
    } finally {
      await list.close();
    }
  });

  test('기본은 자리에 안내 문구만 남기고, 흔적 없이 숨기기를 켜면 자리까지 사라진다', async () => {
    const option = popup.locator('[data-key="blockNoTrace"]');
    const flip = (key) => popup.locator('label.row', { has: popup.locator(`[data-key="${key}"]`) }).click();
    const list = await context.newPage();
    try {
      await blockComment('comment-90001');
      await list.goto(LIST_URL);
      const row = list.locator('a[href$="/r6"]');
      await expectCovered(row);
      await expectCovered(page.locator('#row-text'));
      expect(await label(row)).toBe('"차단한 사용자의 글"');
      expect(await label(page.locator('#row-text'))).toBe('"차단한 사용자의 댓글"');

      // 행의 글자색이 흐려도 문구는 라이트·다크 모드 모두 잘 읽힌다(명암비 7 이상)
      for (const [dark, background] of [[false, [255, 255, 255]], [true, [11, 11, 12]]]) {
        for (const locator of [row, page.locator('#row-text')]) {
          await locator.evaluate((el, on) => {
            document.documentElement.classList.toggle('dark', on);
            el.style.color = 'rgba(128, 128, 128, 0.5)';
          }, dark);
          const { color } = await labelStyle(locator);
          expect(contrast(color.match(/[\d.]+/g).map(Number), background), `${color} (dark: ${dark})`).toBeGreaterThanOrEqual(7);
        }
      }

      // 가린 자리를 눌러도 글이 열리거나 댓글의 클릭 동작이 일어나지 않는다
      for (const [p, locator] of [[list, row], [page, page.locator('#row-text')]]) {
        await p.bringToFront();
        await locator.scrollIntoViewIfNeeded();
        const box = await locator.boundingBox();
        await p.mouse.click(box.x + 30, box.y + box.height / 2);
      }
      expect(list.url()).toBe(LIST_URL);
      await expect(page.locator('#row-text')).toHaveAttribute('data-row-clicks', '0');

      await popup.bringToFront();
      await expect(option).not.toBeChecked();
      await flip('blockNoTrace');
      await expect(row).toBeHidden();
      await expect(list.locator('#list a.row:visible')).toHaveCount(5);
      await expect(page.locator('#row-text')).toBeHidden();
      await expectOpen(page.locator('#row-reply')); // 다른 사람의 답글은 남는다

      await flip('blockNoTrace');
      await expectCovered(row);
      await expectCovered(page.locator('#row-text'));
    } finally {
      await list.close();
    }
  });
});

test.describe('글 목록의 작성자 ID', () => {
  const LIST_API = 'https://api.kone.gg/v1/article/list';
  /** 글: [번호, ID, 화면의 닉네임, 응답의 닉네임(다를 때만)] */
  const PAGE_1 = [
    [1, 'fake_user_01', '가짜닉네임1'],
    [2, 'fake_other', '가짜닉네임1'], // 닉네임만 같은 다른 사람
    [3, 'fake_user_02', '새닉네임2'], // 닉네임을 바꾼 사람
    [4, 'fake_user_04', '가짜닉네임1', '다른닉네임'], // 응답과 화면이 달라 ID를 쓰지 않는 글
  ];
  const PAGE_2 = [[5, 'fake_user_01', '새닉네임1'], [6, 'fake_other', '가짜닉네임1']];
  const body = (page) =>
    Buffer.from(encodeList(page.map(([n, id, nick, sent]) => ({ uuid: uuid(n), author: { id, nick: sent ?? nick } }))));
  /** @type {import('@playwright/test').Page} */
  let popup;
  /** @type {import('@playwright/test').Page} */
  let list;
  const row = (n) => list.locator(`a[href$="/${articleId(uuid(n))}"]`);
  const covered = async (n, yes) => (yes ? expect(row(n)).toHaveAttribute('data-b64d-blocked', /.+/) : expect(row(n)).not.toHaveAttribute('data-b64d-blocked', /.*/));
  const set = (items) => popup.evaluate((v) => chrome.storage.sync.set(v), items);
  const stored = () => popup.evaluate(() => chrome.storage.sync.get(null));

  /** 처음 화면의 응답은 HTML에 넣고 페이지 스크립트가 바로 지운다(SvelteKit처럼). 다음 화면은 fetch로 받는다. */
  function html() {
    const rows = (page) => JSON.stringify(page.map(([n, , nick]) => [articleId(uuid(n)), `글 ${n}`, nick]));
    const data = JSON.stringify({ status: 200, body: body(PAGE_1).toString('base64') });
    return listFixtureHtml().replace(
      '</body>',
      () => `<script type="application/json" data-sveltekit-fetched data-url="${LIST_API}" data-b64>${data}</script>
<script>
  document.querySelector('script[data-sveltekit-fetched]').remove();
  const show = (rows) => { document.getElementById('list').innerHTML = rows.map((r) => row(...r)).join(''); };
  show(${rows(PAGE_1)});
  document.getElementById('next-new').onclick = async () => {
    const call = new AbortController();
    const response = await fetch('${LIST_API}', { signal: call.signal });
    window.received = (await response.arrayBuffer()).byteLength;
    call.abort(); // 코네는 응답을 읽자마자 요청을 중단한다
    show(${rows(PAGE_2)});
  };
</script></body>`,
    );
  }

  test.beforeEach(async () => {
    popup = await context.newPage();
    await popup.goto(`chrome-extension://${await getExtensionId()}/${MANIFEST.action.default_popup}`);
    list = await context.newPage();
    await list.route(LIST_URL, (route) => route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: html() }));
    await list.route(LIST_API, (route) =>
      route.fulfill({ status: 200, contentType: 'application/sef', headers: { 'access-control-allow-origin': '*' }, body: body(PAGE_2) }),
    );
  });

  test.afterEach(async () => {
    await popup.evaluate(() => chrome.storage.sync.clear());
    await list.close();
    await popup.close();
  });

  test('ID로 차단하고 메모한 사용자를 닉네임이 바뀌어도 찾고, 닉네임만 같은 사람은 그대로 둔다', async () => {
    await set({
      'block:fake_user_01': { nick: '가짜닉네임1', at: 1 },
      'block:fake_user_02': { nick: '옛닉네임2', at: 2 },
      'memo:fake_other': { nick: '가짜닉네임1', text: '다른 사람', at: 3 },
    });
    await list.goto(LIST_URL);
    await covered(1, true);
    await covered(2, false);
    await covered(3, true);
    await covered(4, true); // ID를 쓰지 않으면 닉네임으로 찾는다
    await expect(row(2).locator('[data-b64d-memo]').first()).toHaveAttribute('data-b64d-memo', '다른 사람');
    await expect(row(1).locator('[data-b64d-memo]')).toHaveCount(0);

    // 페이지를 넘겨 fetch로 받은 목록도 같고, 페이지는 응답을 그대로 받는다
    await list.locator('#next-new').click();
    await covered(5, true);
    await covered(6, false);
    expect(await list.evaluate(() => window.received)).toBe(body(PAGE_2).length);
    await expect(list.evaluate(() => fetch('https://api.kone.gg/v1/none').then(() => 'ok', (e) => e.name))).resolves.toBe('TypeError');
  });

  test('글 목록에서 우클릭하면 ID로 차단하고 메모한다', async () => {
    await list.goto(LIST_URL);
    await expect(list.locator('html')).toHaveAttribute('data-b64d', 'on');
    const menu = list.locator('.b64d-menu');
    const author = (n) => row(n).locator('span.align-middle:visible');
    // ID를 쓰지 못하는 글은 전처럼 닉네임으로 차단한다
    await author(4).click({ button: 'right' });
    await expect(menu.locator('[data-action="block"]')).toContainText('닉네임 차단');
    await list.keyboard.press('Escape');

    await author(2).click({ button: 'right' });
    await menu.locator('[data-action="memo"]').click();
    await menu.locator('.b64d-menu-input').fill('목록에서');
    await list.keyboard.press('Enter');
    await expect(author(2)).toHaveAttribute('data-b64d-memo', '목록에서');
    await author(1).click({ button: 'right' });
    await expect(menu.locator('[data-action="block"]')).toHaveText('사용자 차단');
    await menu.locator('[data-action="block"]').click();
    await covered(1, true);
    await covered(2, false);
    await expect(async () => expect(Object.keys(await stored()).sort()).toEqual(['block:fake_user_01', 'memo:fake_other'])).toPass();
  });
});

test.describe('링크 만료 표시', () => {
  const KIO = 'https://kio.ac/c/';
  const URLS = {
    alive: `${KIO}aliveAliveAliveAlive00`,
    dead: `${KIO}deadDeadDeadDeadDead00`,
    locked: `${KIO}lockedLockedLocked0000`,
    broken: `${KIO}brokenBrokenBroken0000`,
    mega: 'https://mega.nz/file/AbCdEfGh#secret-key',
    terabox: 'https://1024terabox.com/s/1teraTeraTeraTeraTera00?pwd=secret-key',
    other: 'https://example.com/file.zip',
    far: `${KIO}farFarFarFarFarFarFar0`,
  };
  /** @type {import('@playwright/test').BrowserContext} */
  let ctx;
  let id;
  let worker;

  /** 링크마다 문단 하나. far는 화면 밖에 둔다. */
  function linkHtml() {
    const lines = Object.entries(URLS).map(
      ([name, url]) =>
        `<p id="l-${name}"${name === 'far' ? ' style="margin-top: 6000px"' : ''}>${Buffer.from(url).toString('base64')}</p>`,
    );
    return postFixtureHtml().replace(/(<p id="p-ko")/, `${lines.slice(0, -1).join('\n')}\n$1`).replace(/(<p id="p-none")/, `${lines.at(-1)}\n$1`);
  }

  async function open(context_, html) {
    const page = await context_.newPage();
    await page.route(POST_URL, (route) => route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: html }));
    await page.goto(POST_URL);
    return page;
  }

  /** 서비스 워커의 fetch를 가짜로 바꾸고 요청을 기록한다. */
  function fakeFetch() {
    const page = (status, body) => {
      const json = JSON.stringify({ status, statusText: '', headers: {}, body: btoa(body) });
      return `<script type="application/json" data-sveltekit-fetched data-url="https://api.kio.ac/v0/collection/get" data-b64>${json}<\/script>`;
    };
    globalThis.requests = [];
    globalThis.fetch = async (url, init) => {
      globalThis.requests.push({ url, body: init.body ?? null, credentials: init.credentials });
      const text = /mega/.test(url) ? '[-9]'
        : /terabox/.test(url) ? '{"errno":2130}'
        : /alive|far/.test(url) ? page(200, 'ok')
        : /locked/.test(url) ? page(418, 'dcodecollection:protector_not_provided')
        : /dead/.test(url) ? page(418, 'dcodecollection:not_found')
        : '<title>Just a moment...</title>';
      return { status: 200, url, text: async () => text };
    };
  }

  test.beforeAll(async () => {
    // 서비스 워커의 fetch를 가짜로 바꾸므로 다른 테스트와 브라우저를 나눈다
    ctx = await chromium.launchPersistentContext('', {
      headless: false,
      args: [`--disable-extensions-except=${ROOT}`, `--load-extension=${ROOT}`, '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1'],
    });
    worker = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
    id = new URL(worker.url()).hostname;
    await worker.evaluate(fakeFetch);
  });

  test.afterAll(async () => {
    await ctx?.close();
  });

  test('보이는 링크만 확인해 유효·만료를 표시하고, 자동 디코딩을 끄면 묻지 않는다', async () => {
    const page = await open(ctx, linkHtml());
    const card = (name) => page.locator(`#l-${name} .b64d-card`);
    await expect(card('dead')).toBeVisible();

    const popup = await ctx.newPage();
    await popup.goto(`chrome-extension://${id}/${MANIFEST.action.default_popup}`);
    await expect(popup.locator('#version')).toHaveText(/^v/);
    await page.bringToFront();

    await expect(card('alive').locator('.b64d-sub')).toHaveText('kio.ac · 유효');
    await expect(card('alive').locator('.b64d-mark')).toBeVisible();
    await expect(card('locked').locator('.b64d-sub')).toHaveText('kio.ac · 유효');
    await expect(card('dead').locator('.b64d-sub')).toHaveText('kio.ac · 만료됨');
    await expect(card('dead').locator('.b64d-mark')).toHaveCount(0);
    await expect(card('dead').locator('a')).toHaveCSS('text-decoration-line', 'line-through');
    await expect(card('mega').locator('.b64d-sub')).toHaveText('mega.nz · 만료됨');
    await card('terabox').scrollIntoViewIfNeeded();
    await expect(card('terabox').locator('.b64d-sub')).toHaveText('1024terabox.com · 만료됨');

    // 확인하지 못한 링크와 지원하지 않는 사이트는 지금까지의 카드 그대로
    for (const [name, host] of [['broken', 'kio.ac'], ['other', 'example.com']]) {
      await expect(card(name).locator('.b64d-sub')).toHaveText(host);
      await expect(card(name)).not.toHaveAttribute('data-b64d-link');
    }

    // 화면 밖의 링크는 묻지 않다가, 보이면 묻는다
    let requests = await worker.evaluate(() => globalThis.requests);
    expect(requests.map((r) => new URL(r.url).hostname).sort()).toEqual(['g.api.mega.co.nz', 'kio.ac', 'kio.ac', 'kio.ac', 'kio.ac', 'www.terabox.com']);
    expect(JSON.stringify(requests)).not.toContain('secret-key');
    expect(requests.every((r) => r.credentials === 'omit')).toBe(true);
    await card('far').scrollIntoViewIfNeeded();
    await expect(card('far').locator('.b64d-sub')).toHaveText('kio.ac · 유효');

    // 원문을 보는 동안에는 상태 글자를 빼고, 돌아오면 다시 보인다
    await card('dead').locator('.b64d-toggle').click();
    await expect(card('dead').locator('.b64d-sub')).toHaveText('Base64 원문');
    await card('dead').locator('.b64d-toggle').click();
    await expect(card('dead').locator('.b64d-sub')).toHaveText('kio.ac · 만료됨');

    // 다시 열어도 기억한 결과를 쓴다
    requests = await worker.evaluate(() => globalThis.requests);
    await page.reload();
    await expect(card('dead').locator('.b64d-sub')).toHaveText('kio.ac · 만료됨');
    expect(await worker.evaluate(() => globalThis.requests.length)).toBe(requests.length);

    // 스크린샷(결과 폴더에만 남는다)
    for (const theme of ['light', 'dark']) {
      await page.evaluate((dark) => document.documentElement.classList.toggle('dark', dark), theme === 'dark');
      await card('alive').scrollIntoViewIfNeeded();
      await page.screenshot({ path: test.info().outputPath(`link-status-${theme}.png`) });
    }
    await popup.screenshot({ path: test.info().outputPath('popup.png'), fullPage: true });

    // 끄면 카드가 모두 원문으로 돌아가고, 기억해 둔 결과도 알려 주지 않는다. 다시 켜면 기억한 결과로 표시한다.
    await popup.evaluate(() => chrome.storage.sync.set({ enabled: false }));
    await expect(page.locator('.b64d-card')).toHaveCount(0);
    expect(await popup.evaluate((url) => chrome.runtime.sendMessage({ type: 'link-state', url }), URLS.dead)).toBe('unknown');
    await popup.evaluate(() => chrome.storage.sync.set({ enabled: true }));
    await card('dead').scrollIntoViewIfNeeded();
    await expect(card('dead').locator('.b64d-sub')).toHaveText('kio.ac · 만료됨');
    expect(await worker.evaluate(() => globalThis.requests.filter((r) => /deadDead/.test(r.url)).length)).toBe(1);
    await popup.close();
    await page.close();
  });

  test('다른 글과 함께 인코딩된 주소도 링크가 되고 유효·만료가 표시된다', async () => {
    const b64 = (text) => Buffer.from(text).toString('base64');
    const mixed = `주소 ${URLS.dead}\n비밀번호: 1234`;
    const several = `${URLS.alive}\n${URLS.other}\nhttps://kone.gg/s/e2e`;
    const html = postFixtureHtml()
      .replace(/(<p id="p-ko")/, `<p id="m-mixed">${b64(mixed)}</p><p id="m-several">${b64(several)}</p><p id="m-inlink"><a href="#x">${b64(mixed)}</a></p>\n$1`)
      .replace('7JWI64WV7ZWY7IS47JqU</div>', `${b64(mixed)}</div>`);
    const page = await open(ctx, html);
    const links = (id_) => page.locator(`#${id_} .b64d-text a.b64d-link`);
    /** 링크 뒤에 붙는 상태 글자 */
    const state = (link) => link.evaluate((a) => getComputedStyle(a, '::after').content);

    // 글은 그대로 두고 주소만 링크가 된다
    await expect(links('m-mixed')).toHaveCount(1);
    expect(await page.locator('#m-mixed').evaluate((p) => p.textContent)).toBe(mixed);
    await expect(links('m-mixed')).toHaveAttribute('href', URLS.dead);
    await expect(links('m-mixed')).toHaveAttribute('target', '_blank');
    await expect(links('m-mixed')).toHaveAttribute('rel', 'noopener noreferrer');
    await expect(links('m-several')).toHaveText([URLS.alive, URLS.other, 'https://kone.gg/s/e2e']);
    // 이미 링크 안에 있으면 링크를 겹치지 않는다
    await expect(page.locator('#m-inlink .b64d')).toHaveCount(1);
    await expect(page.locator('#m-inlink a')).toHaveCount(1);

    // 상태는 글자로 끼어들지 않고 표시만 된다
    await expect.poll(() => state(links('m-mixed'))).toBe('"만료됨"');
    await expect(links('m-mixed')).toHaveCSS('text-decoration-line', 'line-through');
    await expect.poll(() => state(links('m-several').nth(0))).toBe('"유효"');
    expect(await state(links('m-several').nth(1))).toBe('none');
    expect(await page.locator('#m-mixed').evaluate((p) => p.textContent)).toBe(mixed);

    // 링크를 누르면 새 탭이 열리고 원문 말풍선은 뜨지 않는다. 댓글이면 댓글 행의 클릭 처리로도 퍼지지 않는다
    const comment = page.locator('#c-text a.b64d-link');
    await page.evaluate(() => {
      window.rowClicks = 0;
      document.getElementById('post-comment').addEventListener('click', () => { window.rowClicks++; });
    });
    for (const link of [links('m-mixed'), comment]) {
      const [tab] = await Promise.all([ctx.waitForEvent('page'), link.click()]);
      await tab.close();
      await expect(page.locator('.b64d-pop')).toHaveCount(0);
    }
    expect(await page.evaluate(() => window.rowClicks)).toBe(0);
    // 나머지 글자를 누르면 지금까지처럼 원문이 나온다
    await page.locator('#m-mixed .b64d').click({ position: { x: 8, y: 8 } });
    await expect(page.locator('.b64d-pop-raw')).toHaveText(b64(mixed));
    await page.keyboard.press('Escape');

    for (const theme of ['light', 'dark']) {
      await page.evaluate((dark) => document.documentElement.classList.toggle('dark', dark), theme === 'dark');
      await page.locator('#m-several').scrollIntoViewIfNeeded();
      await page.screenshot({ path: test.info().outputPath(`links-in-text-${theme}.png`) });
    }
    await page.close();
  });

  test('링크 만료 표시만 끄면 링크는 그대로 두고 어디에도 묻지 않으며, 다시 켜면 표시한다', async () => {
    const popup = await ctx.newPage();
    await popup.goto(`chrome-extension://${id}/${MANIFEST.action.default_popup}`);
    const toggle = popup.locator('input[data-key="linkStatus"]');
    const row = popup.locator('label.row', { has: toggle });
    await expect(toggle).toBeChecked();
    await worker.evaluate(async () => {
      await chrome.storage.session.clear();
      globalThis.requests = [];
    });
    const mixed = Buffer.from(`주소 ${URLS.dead}\n비밀번호: 1234`).toString('base64');
    const page = await open(ctx, linkHtml().replace(/(<p id="l-alive")/, `<p id="m-mixed">${mixed}</p>\n$1`));
    const card = page.locator('#l-dead .b64d-card');
    const link = page.locator('#m-mixed a.b64d-link');
    try {
      await expect(card).toHaveAttribute('data-b64d-link', 'dead');
      await expect(link).toHaveAttribute('data-b64d-link', 'dead');

      // 끄면 이미 붙은 표시도 사라지고, 기억해 둔 결과도 알려 주지 않는다. 카드와 링크는 그대로다
      await row.click();
      await expect(toggle).not.toBeChecked();
      await expect(page.locator('[data-b64d-link]')).toHaveCount(0);
      await expect(card.locator('.b64d-sub')).toHaveText('kio.ac');
      await expect(link).toHaveAttribute('href', URLS.dead);
      const ask = (url) => popup.evaluate((u) => chrome.runtime.sendMessage({ type: 'link-state', url: u }), url);
      expect(await ask(URLS.dead)).toBe('unknown');

      await worker.evaluate(async () => {
        await chrome.storage.session.clear();
        globalThis.requests = [];
      });
      await page.reload();
      await expect(card).toBeVisible();
      await page.bringToFront();
      await page.waitForTimeout(500);
      expect(await worker.evaluate(() => globalThis.requests)).toEqual([]);

      await popup.bringToFront();
      await row.click();
      await expect(toggle).toBeChecked();
      await page.bringToFront();
      await expect(card.locator('.b64d-sub')).toHaveText('kio.ac · 만료됨');
      await expect(link).toHaveAttribute('data-b64d-link', 'dead');
      await popup.setViewportSize({ width: 360, height: 700 });
      for (const colorScheme of ['light', 'dark']) {
        await popup.emulateMedia({ colorScheme });
        await popup.screenshot({ path: test.info().outputPath(`popup-${colorScheme}.png`) });
      }
    } finally {
      await popup.evaluate(() => chrome.storage.sync.clear());
      await page.close();
      await popup.close();
    }
  });

  test('사이트 접근을 막으면 그 사이트에는 묻지 않고, 차례를 기다리는 동안 자동 디코딩을 끄면 남은 링크는 묻지 않는다', async () => {
    const popup = await ctx.newPage();
    await popup.goto(`chrome-extension://${id}/${MANIFEST.action.default_popup}`);
    const ask = (url) => popup.evaluate((u) => chrome.runtime.sendMessage({ type: 'link-state', url: u }), url);

    await worker.evaluate(async () => {
      await chrome.storage.session.clear();
      globalThis.requests = [];
      const real = chrome.permissions.contains;
      chrome.permissions.contains = async ({ origins }) => !origins.includes('https://kio.ac/*');
      globalThis.allowAgain = () => { chrome.permissions.contains = real; };
    });
    expect(await ask(URLS.dead)).toBe('unknown');
    expect(await ask(URLS.terabox)).toBe('dead');
    expect(await ask(URLS.mega)).toBe('dead');
    expect(await worker.evaluate(() => globalThis.requests.map((r) => new URL(r.url).hostname))).toEqual(['www.terabox.com', 'g.api.mega.co.nz']);
    await worker.evaluate(() => globalThis.allowAgain());
    expect(await ask(URLS.dead)).toBe('dead');

    // 응답을 붙잡아 둔 채 링크 6개를 묻고(동시에 4개까지), 끈 뒤에 놓아준다
    await worker.evaluate(async () => {
      await chrome.storage.session.clear();
      const real = globalThis.fetch;
      const release = [];
      let count = 0;
      globalThis.fetch = (url) => {
        count++;
        return new Promise((resolve) => release.push(() => resolve({ status: 404, url, text: async () => '' })));
      };
      globalThis.finishHeld = async () => {
        release.forEach((r) => r());
        await new Promise((r) => setTimeout(r, 300));
        globalThis.fetch = real;
        return count;
      };
      globalThis.heldCount = () => count;
    });
    await popup.evaluate(() => {
      for (let i = 0; i < 6; i++) chrome.runtime.sendMessage({ type: 'link-state', url: `https://kio.ac/c/heldHeldHeldHeldHeld0${i}` });
    });
    await expect.poll(() => worker.evaluate(() => globalThis.heldCount())).toBe(4);
    await popup.evaluate(() => chrome.storage.sync.set({ enabled: false }));
    expect(await worker.evaluate(() => globalThis.finishHeld())).toBe(4);
    await popup.evaluate(() => chrome.storage.sync.set({ enabled: true }));
    await popup.close();
  });
});
