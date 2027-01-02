// 업데이트 안내: 확장의 사본을 예전 버전으로 불러온 뒤 manifest의 버전을 올리고 다시 불러와, 브라우저가 진짜로 갱신하게 한다.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test, expect, chromium } = require('@playwright/test');
const { NOTES } = require('../../src/lib/release-notes.js');

const ROOT = path.join(__dirname, '..', '..');
const URL_A = 'https://kone.gg/s/test/a';
const URL_B = 'https://kone.gg/s/test/b';
const [NEW, MIDDLE, OLD] = NOTES;
const HTML = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>코네</title></head>
  <body style="height: 3000px"><div id="svelte-announcer"></div><button id="page-button">코네 버튼</button></body></html>`;

let context;
let dir;
let extensionId;

function setVersion(version) {
  const file = path.join(dir, 'manifest.json');
  fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), version }));
}

/** 확장 페이지에서 코드를 실행한다. 확장을 다시 불러오면 열려 있던 확장 페이지는 닫히므로 그때마다 새로 연다. */
async function inExtension(fn, arg) {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/src/popup/popup.html`);
  const value = await page.evaluate(fn, arg);
  await page.close();
  return value;
}
const pending = () => inExtension(async () => (await chrome.storage.local.get('notesFrom')).notesFrom);

/** 확장을 version으로 갱신한다. */
async function update(version) {
  setVersion(version);
  const page = await context.newPage();
  await page.goto('chrome://extensions/');
  await page.evaluate(async (id) => {
    await chrome.developerPrivate.updateProfileConfiguration({ inDeveloperMode: true }); // 꺼져 있으면 다시 불러올 때 확장이 꺼진다
    await chrome.developerPrivate.reload(id, { failQuietly: true });
  }, extensionId);
  await page.close();
  await expect.poll(() => inExtension(() => chrome.runtime.getManifest().version).catch(() => null)).toBe(version);
  await expect.poll(pending).toBeDefined(); // 서비스 워커가 갱신을 적을 때까지 기다린다
}

async function open(url = URL_A) {
  const page = await context.newPage();
  await page.goto(url);
  await expect(page.locator('html')).toHaveAttribute('data-b64d', 'on');
  return page;
}
const card = (page) => page.getByRole('dialog', { name: 'Kone Helper 업데이트 안내' });
/** 안내가 늦게 떠도 놓치지 않게 조금 기다려 본다. */
async function expectNoCard(page) {
  await page.waitForTimeout(500);
  await expect(card(page)).toHaveCount(0);
}

test.beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kone-helper-e2e-'));
  for (const name of ['manifest.json', 'icons', 'src']) fs.cpSync(path.join(ROOT, name), path.join(dir, name), { recursive: true });
  setVersion(OLD.version);
  // Playwright의 탭은 뒤에 있어도 보이는 것으로 나오므로, 탭이 숨겨졌는지를 페이지 제목으로 정하게 한다
  const file = path.join(dir, 'src', 'content', 'update-notes.js');
  const code = fs.readFileSync(file, 'utf8');
  const faked = code.replace("document.visibilityState === 'visible'", "document.title !== 'hidden'");
  expect(faked).not.toBe(code);
  fs.writeFileSync(file, faked);
  context = await chromium.launchPersistentContext('', {
    headless: false,
    args: [`--disable-extensions-except=${dir}`, `--load-extension=${dir}`, '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1'],
  });
  await context.route((url) => /^(https?|wss?):$/.test(url.protocol), (route) =>
    [URL_A, URL_B].includes(route.request().url())
      ? route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: HTML })
      : route.abort('blockedbyclient'),
  );
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  extensionId = new URL(worker.url()).host;
});

test.afterEach(async () => {
  await context?.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('처음 설치하면 뜨지 않고, 갱신하면 건너뛴 버전까지 한 번만 뜬다', async () => {
  const first = await open();
  await expectNoCard(first);
  await first.close();

  await update(MIDDLE.version);
  await update(NEW.version); // 앞의 갱신을 보기 전에 또 갱신됐다
  expect(await pending()).toBe(OLD.version);

  const page = await open();
  await expect(card(page)).toBeVisible();
  await expect(card(page).locator('.b64d-notes-head')).toHaveText(`Kone Helper가 ${NEW.version} 버전으로 업데이트되었습니다`);
  await expect(card(page).locator('.b64d-notes-version')).toHaveText([NEW.version, MIDDLE.version]);
  await expect(card(page).locator('li')).toHaveText([...NEW.items, ...MIDDLE.items]);
  await expect(card(page).getByRole('link', { name: '자세히' })).toHaveAttribute('href', `https://github.com/starark957/kone-helper/releases/tag/v${NEW.version}`);

  // 초점을 가져오지 않고, 뒤의 페이지를 그대로 쓸 수 있다
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
  await page.locator('#page-button').click();
  // 가로로는 가운데, 세로로는 가운데보다 조금 아래이고, 작은 창에서도 화면을 넘지 않는다
  for (const [name, width, height] of [['wide', 1280, 800], ['narrow', 360, 420]]) {
    await page.setViewportSize({ width, height });
    const box = await card(page).boundingBox();
    expect(Math.abs(box.x + box.width / 2 - (await page.evaluate(() => document.documentElement.clientWidth)) / 2), name).toBeLessThanOrEqual(1);
    expect(box.x, name).toBeGreaterThanOrEqual(0);
    expect(box.y, name).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height, name).toBeLessThanOrEqual(height);
    if (name === 'wide') expect(box.y + box.height / 2).toBeGreaterThan(height / 2);
    for (const theme of ['light', 'dark']) {
      await page.evaluate((dark) => document.documentElement.classList.toggle('dark', dark), theme === 'dark');
      await page.screenshot({ path: test.info().outputPath(`notes-${name}-${theme}.png`), animations: 'disabled' });
    }
  }

  // 다른 탭에는 뜨지 않고, 닫은 뒤 새로 열어도 다시 뜨지 않는다
  const other = await open(URL_B);
  await expectNoCard(other);
  await page.bringToFront();
  await card(page).getByRole('button', { name: '닫기' }).click();
  await expect(card(page)).toHaveCount(0);
  await page.reload();
  await expectNoCard(page);
  expect(await pending()).toBeUndefined();
});

test('여러 탭이 함께 물어도 하나만 받고, 보이지 않는 탭은 볼 때까지 가져가지 않는다', async () => {
  await update(NEW.version);
  const taken = await inExtension(async () => {
    const answers = await Promise.all([1, 2, 3].map(() => chrome.runtime.sendMessage({ type: 'take-notes' })));
    return answers.map((notes) => notes.length);
  });
  expect(taken.sort()).toEqual([0, 0, 2]); // OLD 뒤의 두 버전

  const hidden = await context.newPage();
  await hidden.route(URL_B, (route) => route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: HTML.replace('<title>코네', '<title>hidden') }));
  await hidden.goto(URL_B);
  await expect(hidden.locator('html')).toHaveAttribute('data-b64d', 'on');
  await inExtension((notesFrom) => chrome.storage.local.set({ notesFrom }), MIDDLE.version);
  await expectNoCard(hidden);
  expect(await pending()).toBe(MIDDLE.version);
  await hidden.evaluate(() => {
    document.title = '코네';
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(card(hidden)).toBeVisible();
  await expect(card(hidden).locator('.b64d-notes-version')).toHaveCount(0); // 한 버전뿐이면 제목에 있는 버전을 되풀이하지 않는다
  await card(hidden).getByRole('button', { name: '닫기' }).focus();
  await hidden.keyboard.press('Escape');
  await expect(card(hidden)).toHaveCount(0);
});

test('안내에서 설정 페이지를 열어 끌 수 있고, 안내는 닫을 때까지 남는다', async () => {
  await update(NEW.version);
  const page = await open();
  const link = card(page).getByRole('button', { name: '설정에서 끌 수 있습니다' });
  const count = context.pages().length;
  await link.evaluate((button) => button.click()); // 페이지의 스크립트가 누른 것
  await page.waitForTimeout(500);
  expect(context.pages()).toHaveLength(count);

  const opened = context.waitForEvent('page');
  await link.click();
  const options = await opened;
  await expect(options).toHaveURL(`chrome-extension://${extensionId}/src/options/options.html`);
  await expect(options.getByRole('combobox', { name: '업데이트 알림' })).toBeVisible();
  await expect(card(page)).toBeVisible();
});

test('페이지가 먼저 열리고 갱신이 나중에 적혀도 뜬다', async () => {
  await update(NEW.version);
  await inExtension(() => chrome.storage.local.clear());
  const page = await open();
  await expectNoCard(page);
  await inExtension((notesFrom) => chrome.storage.local.set({ notesFrom }), MIDDLE.version);
  await expect(card(page)).toBeVisible();
});

test('설정에서 알릴 갱신을 고르고, 끄면 뜨지 않으며 나중에 켜도 지난 갱신은 뜨지 않는다', async () => {
  await update(NEW.version);
  const options = await context.newPage();
  await options.goto(`chrome-extension://${extensionId}/src/options/options.html`);
  const level = options.getByRole('combobox', { name: '업데이트 알림' });
  await expect(level).toHaveValue('all');
  await expect(level.locator('option')).toHaveText(['끔', '큰 업데이트만', '모든 업데이트']);
  await level.selectOption('끔');
  await expect.poll(() => options.evaluate(() => chrome.storage.sync.get(null))).toEqual({ updateNotes: 'off' });

  const page = await open();
  await expectNoCard(page);
  await expect.poll(pending).toBeUndefined();
  await options.bringToFront();
  await level.selectOption('모든 업데이트');
  await expect.poll(() => options.evaluate(() => chrome.storage.sync.get(null))).toEqual({ updateNotes: 'all' });
  await page.reload();
  await expectNoCard(page);

  // 지난 요약은 정보 화면에서 볼 수 있다
  await options.locator('nav a', { hasText: '정보' }).click();
  await expect(options.locator('#notes h4')).toHaveText(NOTES.map((n) => n.version));
  await expect(options.locator('#notes li')).toHaveText(NOTES.flatMap((n) => n.items));
});
