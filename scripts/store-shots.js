// Chrome 웹 스토어용 이미지를 만든다: store/images/*.jpg
// store/shots.html의 장면을 헤드리스 Chromium(Edge·Chrome)으로 열어 찍는다. 외부 패키지 없이 Node 기본 기능만 쓴다.
//   node scripts/store-shots.js            (브라우저 자동 탐색)
//   BROWSER="C:\...\msedge.exe" node scripts/store-shots.js
//   node scripts/store-shots.js --frames <빈 폴더> [이름…]   (이미지 대신 README용 GIF의 프레임. scripts/make-gifs.py가 묶는다)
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
 * 장면: 한 장에 기능 하나를 보이는 스크린샷 1280×800 5장, 로고와 한 줄만 있는 작은 홍보 타일 440×280과 README 배너.
 * w·h는 이미지 크기이고, scale이 있으면 그만큼 작게 그려 키워 찍는다.
 * hover가 있으면 마우스를 그 요소에 올려 두고 찍는다.
 * board가 있으면 게시판 주소로 열고, 새 글을 올려 자동 새로고침이 펼친 모습을 찍는다.
 */
const SHOTS = [
  { scene: 'post', file: 'screenshot-1-post.jpg', w: 1280, h: 800, scale: 1.25, click: '[data-b64d-clickable]', clickIndex: 2 },
  { scene: 'refresh', file: 'screenshot-3-refresh.jpg', w: 1280, h: 800, scale: 1.25, board: true },
  { scene: 'links', file: 'screenshot-4-links.jpg', w: 1280, h: 800, scale: 1.25 },
  { scene: 'users', file: 'screenshot-5-users.jpg', w: 1280, h: 800, scale: 1.25, rightClick: '#comment-9002 a' },
  { scene: 'products', file: 'screenshot-6-products.jpg', w: 1280, h: 800, scale: 1.25, hover: 'a[data-b64d-product]' },
  { scene: 'tile', file: 'promo-small-440x280.jpg', w: 440, h: 280 },
  { scene: 'banner', file: 'banner.jpg', w: 1280, h: 400, scale: 1.6 },
];

/**
 * README용 GIF: 이름(store/images/<이름>.gif) → 장면, 길이, 할 일 [시각(ms), 종류, 값].
 * - run: 페이지에서 실행할 코드
 * - move: 마우스를 요소로 옮긴다. 값은 선택자이고, 여러 개 중 하나면 [선택자, 순번]
 * - click, rightClick: 마우스가 있는 곳을 누른다
 * - type: 한 글자씩 적는다
 */
const GIFS = {
  // 길이는 아이콘이 도는 시간(1.6초)의 배수라 이어서 반복된다.
  refresh: { scene: 'refresh', board: true, ms: 6400, steps: [[1600, 'run', '__b64dAddPosts()']] },
  users: {
    scene: 'users',
    ms: 11000,
    steps: [
      [400, 'move', '#comment-9000 .c-meta a'],
      [1300, 'rightClick'],
      [1800, 'move', '.b64d-menu-item[data-action="memo"]'],
      [2600, 'click'],
      [3000, 'type', '작품 추천 잘해 줌'],
      [4300, 'move', '.b64d-menu-swatch[data-color="#60bb83"]'],
      [5000, 'click'],
      [5300, 'move', '.b64d-menu-btn[type="submit"]'],
      [6000, 'click'],
      [7000, 'move', '#comment-9001 .c-meta a'],
      [7700, 'rightClick'],
      [8200, 'move', '.b64d-menu-item[data-action="block"]'],
      [9000, 'click'],
    ],
  },
  post: {
    scene: 'post',
    ms: 6600,
    steps: [
      [1500, 'run', '__b64dStart()'],
      [2800, 'move', ['[data-b64d-clickable]', 1]],
      [3700, 'click'],
    ],
  },
  list: { scene: 'list', ms: 5000, steps: [[1500, 'run', '__b64dStart()']] },
  links: {
    scene: 'links',
    ms: 6000,
    steps: [
      [1200, 'run', '__b64dStart()'],
      [2200, 'run', '__b64dAnswerLink(0)'],
      [2600, 'run', '__b64dAnswerLink(1)'],
      [3000, 'run', '__b64dAnswerLink(2)'],
    ],
  },
  products: {
    scene: 'products',
    ms: 7200,
    steps: [
      [1200, 'run', '__b64dStart()'],
      [1900, 'move', ['a[data-b64d-product]', 0]],
      [4300, 'move', ['a[data-b64d-product]', 1]],
      [6500, 'move', '#post-article h1'],
    ],
  },
  wide: {
    scene: 'wide',
    ms: 7200,
    steps: [
      [700, 'move', '[data-key="wideLayout"]'],
      [1600, 'click'],
      [3200, 'move', '[data-key="hideSubInfo"]'],
      [4000, 'click'],
    ],
  },
};
const GIF_SIZE = { w: 1280, h: 800, scale: 1.25 };
/** 프레임 간격(make-gifs.py의 FRAME_MS와 같다), 마우스를 옮기는 시간, 한 글자를 적는 시간 */
const FRAME_MS = 50;
const MOVE_MS = 600;
const TYPE_MS = 100;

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

/** GIF를 찍는 페이지에 넣는 코드: 마우스 화살표, 누른 자리의 동그라미, 애니메이션 시각 맞추기 */
function installGifTools() {
  const style = document.createElement('style');
  style.textContent = `
    * { caret-color: transparent !important; } /* 깜박이는 입력 커서는 찍을 때마다 달라진다 */
    #gif-mouse { position: fixed; left: 0; top: 0; z-index: 2147483647; width: 22px; height: 22px; pointer-events: none; }
    .gif-ring { position: fixed; z-index: 2147483646; width: 36px; height: 36px; margin: -18px; border-radius: 50%;
      border: 2px solid #ef4444; opacity: 0; pointer-events: none; }`;
  document.head.append(style);
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.id = 'gif-mouse';
  svg.setAttribute('viewBox', '0 0 22 22');
  svg.innerHTML = '<path d="M2 1v16l4.4-4 2.9 6.6 3-1.3-2.9-6.5H15z" fill="#111" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/>';
  // 확장이 지켜보는 body 밖에 둔다
  const starts = new WeakMap();
  globalThis.__gif = {
    mouse(x, y) {
      if (!svg.isConnected) document.documentElement.append(svg);
      svg.style.transform = `translate(${x - 2}px, ${y - 1}px)`;
    },
    ring(x, y) {
      const ring = document.createElement('div');
      ring.className = 'gif-ring';
      ring.style.left = `${x}px`;
      ring.style.top = `${y}px`;
      document.documentElement.append(ring);
      ring.animate([{ opacity: 1, transform: 'scale(0.3)' }, { opacity: 0, transform: 'scale(1)' }], 450);
    },
    /** 가운데 좌표. 넓은 글자 요소는 앞쪽을 가리킨다. */
    at(selector, index) {
      const el = document.querySelectorAll(selector)[index];
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.left + Math.min(r.width / 2, 60), y: r.top + r.height / 2 };
    },
    async seek(t) {
      for (const a of document.getAnimations()) {
        if (!starts.has(a)) starts.set(a, t);
        const now = t - starts.get(a);
        if (now >= a.effect.getComputedTiming().endTime) a.finish();
        else {
          a.pause();
          a.currentTime = now;
        }
      }
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    },
  };
}

/**
 * GIF 하나의 프레임을 dir에 찍는다. 애니메이션을 멈춰 두고 시각을 옮겨 가며 한 장씩 찍어서,
 * 찍는 속도와 관계없이 실제 빠르기로 보인다. 마우스와 글자는 브라우저의 실제 입력으로 보낸다.
 */
async function captureFrames(page, clip, dir, gif) {
  fs.mkdirSync(dir, { recursive: true });
  const evaluate = async (expression) => {
    const { result, exceptionDetails } = await page.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  const steps = gif.steps.flatMap(([at, kind, value]) => (kind === 'type' ? [...value].map((ch, i) => [at + i * TYPE_MS, 'key', ch]) : [[at, kind, value]]));
  let mouse = { x: clip.width * 0.85, y: clip.height * 0.85 };
  let move = null;
  const putMouse = async () => {
    await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...mouse });
    await evaluate(`__gif.mouse(${mouse.x}, ${mouse.y})`);
  };
  const press = async (button) => {
    await evaluate(`__gif.ring(${mouse.x}, ${mouse.y})`);
    for (const type of ['mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type, ...mouse, button, clickCount: 1 });
  };
  const run = {
    run: (code) => evaluate(code),
    async move(target, at) {
      const [selector, index] = [target, 0].flat();
      const to = await evaluate(`__gif.at(${JSON.stringify(selector)}, ${index})`);
      if (!to) throw new Error(`${gif.scene}: 마우스를 옮길 요소(${selector})가 없습니다.`);
      move = { from: mouse, to, at };
    },
    click: () => press('left'),
    rightClick: () => press('right'),
    key: (text) => page.send('Input.insertText', { text }),
  };

  await evaluate(`(${installGifTools})()`);
  if (steps.some(([, kind]) => kind === 'move')) await putMouse();
  for (let t = 0, n = 0; t < gif.ms; t += FRAME_MS, n++) {
    while (steps.length > 0 && steps[0][0] <= t) {
      const [at, kind, value] = steps.shift();
      await run[kind](value, at);
      await sleep(50); // 확장이 저장하고 화면에 반영하는 시간
    }
    if (move) {
      const p = Math.min(1, (t - move.at) / MOVE_MS);
      const ease = p * p * (3 - 2 * p);
      mouse = { x: move.from.x + (move.to.x - move.from.x) * ease, y: move.from.y + (move.to.y - move.from.y) * ease };
      if (p === 1) move = null;
      await putMouse();
    }
    await evaluate(`__gif.seek(${t})`);
    const { data } = await page.send('Page.captureScreenshot', { format: 'png', clip });
    fs.writeFileSync(path.join(dir, `${String(n).padStart(3, '0')}.png`), Buffer.from(data, 'base64'));
  }
}

async function main() {
  const framesAt = process.argv.indexOf('--frames');
  const framesDir = framesAt < 0 ? null : process.argv[framesAt + 1];
  if (framesDir === undefined) throw new Error('--frames 뒤에 프레임을 넣을 폴더를 적어 주세요.');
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
    fs.mkdirSync(OUT, { recursive: true });

    const only = process.argv.slice(framesAt + 2);
    const gifs = Object.entries(GIFS).filter(([name]) => only.length === 0 || only.includes(name));
    const jobs = framesDir ? gifs.map(([name, gif]) => ({ name, ...GIF_SIZE, ...gif })) : SHOTS;
    for (const s of jobs) {
      const scale = s.scale ?? 1;
      const size = { width: s.w / scale, height: s.h / scale };
      await page.send('Emulation.setDeviceMetricsOverride', { ...size, deviceScaleFactor: scale, mobile: false });
      const url = s.board ? new URL(`http://127.0.0.1:${board.address().port}/s/example`) : pathToFileURL(path.join(ROOT, 'store', 'shots.html'));
      url.search = `?scene=${s.scene}${framesDir ? '&gif' : ''}`;
      const loaded = page.once('Page.loadEventFired');
      await page.send('Page.navigate', { url: url.href });
      await loaded;
      await sleep(600); // 콘텐츠 스크립트 처리·폰트 로드
      if (framesDir) {
        await captureFrames(page, { x: 0, y: 0, ...size, scale: 1 }, path.join(framesDir, s.name), s);
        console.log(`${s.name}: ${s.ms / 1000}초`);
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
      if (s.hover) {
        const { result } = await page.send('Runtime.evaluate', {
          expression: `(() => { const r = document.querySelector(${JSON.stringify(s.hover)})?.getBoundingClientRect();
            return r && { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`,
          returnByValue: true,
        });
        if (!result.value) throw new Error(`${s.scene}: 마우스를 올릴 요소(${s.hover})가 없습니다.`);
        await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...result.value });
        await sleep(800); // 미리보기가 뜰 때까지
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
