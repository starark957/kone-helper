// Chrome 웹 스토어용 이미지를 만든다: store/images/*.jpg
// store/shots.html의 장면을 헤드리스 Chromium(Edge·Chrome)으로 열어 찍는다. 외부 패키지 없이 Node 기본 기능만 쓴다.
//   node scripts/store-shots.js            (브라우저 자동 탐색)
//   BROWSER="C:\...\msedge.exe" node scripts/store-shots.js
//   node scripts/store-shots.js --frames <빈 폴더>   (이미지 대신 자동 새로고침 GIF의 프레임. scripts/refresh-gif.py가 묶는다)
'use strict';

const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { pathToFileURL } = require('node:url');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'store', 'images');
const PORT = 9333;

/**
 * 장면: 스크린샷 1280×800 7장(스토어에 올릴 5장은 store/listing.md에 있다), 작은 홍보 타일 440×280 1장.
 * w·h는 이미지 크기이고, scale이 있으면 그만큼 작게 그려 키워 찍는다.
 * board가 있으면 게시판 주소로 열고, 새 글을 올려 자동 새로고침이 펼친 모습을 찍는다.
 */
const SHOTS = [
  { scene: 'post', file: 'screenshot-1-post.jpg', w: 1280, h: 800, scale: 1.25, click: '[data-b64d-clickable]', clickIndex: 3 },
  { scene: 'list', file: 'screenshot-2-list.jpg', w: 1280, h: 800, scale: 1.25 },
  { scene: 'refresh', file: 'screenshot-3-refresh.jpg', w: 1280, h: 800, scale: 1.25, board: true },
  { scene: 'links', file: 'screenshot-4-links.jpg', w: 1280, h: 800, scale: 1.25 },
  { scene: 'users', file: 'screenshot-5-users.jpg', w: 1280, h: 800, scale: 1.25, rightClick: '#comment-9002 a' },
  { scene: 'overview', file: 'overview.jpg', w: 1280, h: 800, scale: 1.25, board: true },
  { scene: 'dark', file: 'settings-dark.jpg', w: 1280, h: 800, dark: true, click: '.b64d-toggle', clickIndex: 0 },
  { scene: 'tile', file: 'promo-small-440x280.jpg', w: 440, h: 280, board: true },
];

function findBrowser() {
  if (process.env.BROWSER) return process.env.BROWSER;
  const pf = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA].filter(Boolean);
  const fixed = [
    ...pf.map((p) => path.join(p, 'Google', 'Chrome', 'Application', 'chrome.exe')),
    ...pf.map((p) => path.join(p, 'Microsoft', 'Edge', 'Application', 'msedge.exe')),
  ];
  for (const f of fixed) if (fs.existsSync(f)) return f;
  // Edge 런타임(EdgeCore\<버전>\msedge.exe)
  for (const p of pf) {
    const core = path.join(p, 'Microsoft', 'EdgeCore');
    if (!fs.existsSync(core)) continue;
    const vers = fs.readdirSync(core).sort().reverse();
    for (const v of vers) {
      const f = path.join(core, v, 'msedge.exe');
      if (fs.existsSync(f)) return f;
    }
  }
  throw new Error('Chromium 계열 브라우저를 찾지 못했습니다. BROWSER 환경 변수로 경로를 알려 주세요.');
}

/** GIF의 프레임 간격, 새 글이 올라오기 전의 시간, 전체 시간. 전체는 아이콘이 도는 시간(1.6초)의 배수라 이어서 반복된다. */
const FRAME_MS = 50;
const BEFORE_MS = 1600;
const TOTAL_MS = 6400;

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png' };

/** 자동 새로고침은 게시판 주소(/s/<이름>)에서만 돌아서, 그 장면은 파일 대신 이 서버로 연다. */
function serveBoard() {
  const server = http.createServer((req, res) => {
    const { pathname } = new URL(req.url, 'http://127.0.0.1');
    const name = pathname === '/s/example' ? 'store/shots.html' : pathname.replace(/^\/s\//, '/store/');
    fs.readFile(path.join(ROOT, name), (err, body) => {
      res.writeHead(err ? 404 : 200, { 'content-type': TYPES[path.extname(name)] ?? 'application/octet-stream' });
      res.end(err ? '' : body);
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function connect() {
  for (let i = 0; i < 50; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      const page = list.find((t) => t.type === 'page');
      if (page) return page.webSocketDebuggerUrl;
    } catch {
      // 아직 뜨는 중
    }
    await sleep(200);
  }
  throw new Error('브라우저 디버깅 포트에 연결하지 못했습니다.');
}

function cdp(wsUrl) {
  const ws = new WebSocket(wsUrl);
  let id = 0;
  const pending = new Map();
  const events = new Map();
  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
    } else if (msg.method && events.has(msg.method)) {
      events.get(msg.method)(msg.params);
      events.delete(msg.method);
    }
  };
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      pending.set(++id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  const once = (method) => new Promise((resolve) => events.set(method, resolve));
  return new Promise((resolve) => {
    ws.onopen = () => resolve({ send, once, close: () => ws.close() });
  });
}

/** 애니메이션을 멈춰 두고 시각을 옮겨 가며 한 장씩 찍는다. 찍는 속도와 관계없이 실제 빠르기로 보인다. */
async function captureFrames(page, clip, dir) {
  fs.mkdirSync(dir, { recursive: true });
  for (let t = 0, n = 0; t < TOTAL_MS; t += FRAME_MS, n++) {
    await page.send('Runtime.evaluate', {
      expression: `(async () => {
        if (${t} === ${BEFORE_MS}) { __b64dAddPosts(); await new Promise((r) => setTimeout(r)); }
        for (const a of document.getAnimations()) {
          a.pause();
          a.currentTime = a.effect.target.closest('.b64d-refresh') ? ${t} : ${t - BEFORE_MS};
        }
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      })()`,
      awaitPromise: true,
    });
    const { data } = await page.send('Page.captureScreenshot', { format: 'png', clip });
    fs.writeFileSync(path.join(dir, `${String(n).padStart(3, '0')}.png`), Buffer.from(data, 'base64'));
  }
}

async function main() {
  const framesAt = process.argv.indexOf('--frames');
  const framesDir = framesAt < 0 ? null : process.argv[framesAt + 1];
  if (framesDir === undefined) throw new Error('--frames 뒤에 프레임을 넣을 폴더를 적어 주세요.');
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
  const browser = findBrowser();
  const board = await serveBoard();
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'b64d-shots-'));
  const proc = spawn(browser, [
    '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
    '--allow-file-access-from-files', '--hide-scrollbars', '--force-device-scale-factor=1',
    '--no-first-run', '--no-default-browser-check', 'about:blank',
  ], { stdio: 'ignore' });

  try {
    const page = await cdp(await connect());
    await page.send('Page.enable');
    await page.send('Runtime.enable');
    // 팝업 iframe에도 가짜 chrome.* 를 넣는다 (모든 프레임에서 문서보다 먼저 실행됨)
    const stub = fs.readFileSync(path.join(ROOT, 'store', 'chrome-stub.js'), 'utf8');
    await page.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `globalThis.__b64dVersion = ${JSON.stringify(manifest.version)};
${stub}`,
    });
    fs.mkdirSync(OUT, { recursive: true });

    for (const s of framesDir ? SHOTS.filter(({ scene }) => scene === 'refresh') : SHOTS) {
      const scale = s.scale ?? 1;
      const size = { width: s.w / scale, height: s.h / scale };
      await page.send('Emulation.setDeviceMetricsOverride', { ...size, deviceScaleFactor: scale, mobile: false });
      await page.send('Emulation.setEmulatedMedia', {
        features: [{ name: 'prefers-color-scheme', value: s.dark ? 'dark' : 'light' }],
      });
      const url = s.board ? new URL(`http://127.0.0.1:${board.address().port}/s/example`) : pathToFileURL(path.join(ROOT, 'store', 'shots.html'));
      url.search = `?scene=${s.scene}`;
      const loaded = page.once('Page.loadEventFired');
      await page.send('Page.navigate', { url: url.href });
      await loaded;
      await sleep(600); // 콘텐츠 스크립트 처리·폰트 로드
      if (framesDir) {
        await captureFrames(page, { x: 0, y: 0, ...size, scale: 1 }, framesDir);
        continue;
      }
      if (s.board) {
        const { result } = await page.send('Runtime.evaluate', {
          expression: `(async () => { __b64dAddPosts(); await new Promise((r) => setTimeout(r, 1500));
            return Boolean(document.querySelector('[data-b64d-new-line]') && document.querySelector('.b64d-refresh')); })()`,
          awaitPromise: true,
          returnByValue: true,
        });
        if (!result.value) throw new Error(`${s.scene}: 경계선이나 새로고침 표시가 나오지 않았습니다.`);
      }
      if (s.click) {
        const { result } = await page.send('Runtime.evaluate', {
          expression: `(() => { const el = document.querySelectorAll(${JSON.stringify(s.click)})[${s.clickIndex}];
            if (!el) return false; el.click(); return true; })()`,
          returnByValue: true,
        });
        if (!result.value) throw new Error(`${s.scene}: 누를 요소(${s.click})가 없습니다.`);
        await sleep(500); // 애니메이션
      }
      if (s.rightClick) {
        const { result } = await page.send('Runtime.evaluate', {
          expression: `(() => { const el = document.querySelector(${JSON.stringify(s.rightClick)});
            if (!el) return false;
            const r = el.getBoundingClientRect();
            el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: r.right - 8, clientY: r.bottom - 4 }));
            return Boolean(document.querySelector('.b64d-menu')); })()`,
          returnByValue: true,
        });
        if (!result.value) throw new Error(`${s.scene}: 우클릭 메뉴(${s.rightClick})가 열리지 않았습니다.`);
        await sleep(500);
      }
      const { data } = await page.send('Page.captureScreenshot', {
        format: 'jpeg', quality: 95,
        clip: { x: 0, y: 0, ...size, scale: 1 },
      });
      fs.writeFileSync(path.join(OUT, s.file), Buffer.from(data, 'base64'));
      console.log(`store/images/${s.file} (${s.w}×${s.h})`);
    }
    // 브라우저를 정상 종료한다. 첫 프로세스만 kill하면 자식 프로세스가 남아 임시 프로필을 지우지 못한다.
    await page.send('Browser.close').catch(() => {});
    page.close();
  } finally {
    board.close();
    board.closeAllConnections();
    const exited = new Promise((r) => proc.once('exit', r));
    if (proc.exitCode === null) await Promise.race([exited, sleep(5000)]);
    if (proc.exitCode === null) proc.kill();
    await sleep(500);
    try {
      fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
    } catch {
      console.warn(`임시 프로필을 지우지 못했습니다: ${profile}`);
    }
  }
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
