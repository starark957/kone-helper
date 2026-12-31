// 글 목록 자동 새로고침: 새 글이 올라오면 사용자가 새로고침하지 않아도 목록 위에 펼쳐 보여 준다.
//
// 1. 페이지가 보냈던 목록 요청을 그대로 다시 보내(list-data.js) 첫 글이 처음 보는 글인지 본다.
// 2. 새 글이 있거나 목록을 다시 받은 지 오래되었을 때(refreshMaxSkip)만 페이지의 라우터에 새로고침을 맡긴다.
//    지금 주소와 같은 링크를 누르면 코네(SvelteKit)는 화면을 새로 열지 않고 데이터만 다시 받아, 글 ID가 같은 행은
//    그대로 두고 새 글의 행만 더한다(2026-12-28 확인). 남은 행의 댓글 수 등은 제자리에서 바뀐다(2026-12-31 확인).
//    처음 연 화면의 목록은 HTML에 들어 있어 다시 보낼 요청이 없다. 그때는 1을 건너뛴다.
// 3. 행이 더해지면 원래 있던 글 위에 경계선을 긋고 새 글을 펼친다. 사용자가 직접 목록을 다시 받은 때도 같다.
//
// 라우터에 바로 맡기지 않고 먼저 묻는 까닭: 라우터가 목록을 받지 못하면 보던 목록이 오류 화면으로 바뀌고,
// 받을 때마다 위쪽에 진행 막대가 지나간다.
(function (root) {
  'use strict';

  const { articleList, replacer, selectors, settings } = root.B64D;

  /** 주기는 설정(refreshSeconds)에서 고른다. 자동이면 period가 정한다. 실패하면 두 배씩, MAX_INTERVAL_MS까지 늘린다. */
  const SECOND_MS = 1000; // E2E가 이 값을 줄여서 돌린다
  const MAX_INTERVAL_MS = 5 * 60_000;
  /** 자동인데 글을 올린 시각을 모를 때의 주기(초) */
  const DEFAULT_SECONDS = 30;
  /** 올린 시각을 기억할 글의 수 */
  const MAX_POSTED = 500;
  /** 기억할 목록 요청 수(list-data.js와 같다) */
  const MAX_REQUESTS = 10;

  /** 새 글 하나를 펼치는 시간, 다음 글까지의 간격, 마지막 글이 펼쳐지기 시작할 때까지의 최대 시간 */
  const UNFOLD_MS = 320;
  const UNFOLD_STEP_MS = 70;
  const UNFOLD_SPREAD_MS = 900;

  /** 경계선. 원래 있던 첫 글의 위(above)에 긋고, 원래 있던 글이 화면에 없으면 마지막 새 글의 아래(below)에 긋는다. */
  const LINE_ATTR = 'data-b64d-new-line';
  /** 경계선을 보이는 시간(다른 탭을 보는 동안은 세지 않는다)과 사라지는 시간 */
  const LINE_MS = 30_000;
  const LINE_FADE_MS = 800;

  /** 열려 있는 동안 목록을 바꾸면 하던 일이 끊기는 것: 닉네임 메뉴, 페이지의 대화 상자와 메뉴, 관리자가 고른 글 */
  const BUSY = [
    '.b64d-menu',
    'dialog[open]',
    ':is([role="dialog"], [role="menu"], [role="listbox"]):popover-open',
    `${selectors.list.root} [role="checkbox"][aria-checked="true"]`,
  ].join(', ');

  /** 목록 위에서 마우스가 이만큼 멈춰 있으면 글을 누르려는 것이 아니라고 본다. */
  const AIM_MS = 3 * SECOND_MS;

  let options = { autoRefresh: false, refreshIndicator: false };
  /** content.js의 처리(디코딩, 차단, 메모). 새 행을 펼치기 전에 부른다. */
  let rescan = null;

  /** 목록을 마지막으로 본 주소와, 그 주소에서 본 모든 글의 ID */
  let page = null;
  let seen = new Set();
  /** 목록 요청의 번호 → 받은 글 ID들. 번호의 요청은 list-data.js가 기억한다. */
  const requests = new Map();

  /** 글 ID → 올린 시각(ms) */
  const posted = new Map();

  /** 경계선을 LINE_MS 뒤에 지우는 애니메이션. 경계선이 없으면 null */
  let lineFade = null;

  /** 새로고침이 돌고 있는 주소. 멈춰 있으면 null */
  let running = null;
  /** 마지막으로 돌던 주소. 다른 탭에 다녀온 것과 다른 화면에 다녀온 것을 구분한다. */
  let lastPage = null;
  let timer = 0;
  let lastTry = 0;
  /** 라우터가 목록을 마지막으로 다시 받은 시각. 다른 화면에서 왔으면 그 화면을 연 시각 */
  let lastRefresh = 0;
  /** 목록 위에서 마우스를 마지막으로 움직이거나 누른 시각. 목록을 벗어나면 0 */
  let lastAim = 0;
  /** 예약된 확인이 마우스가 멈추기를 기다리는 것인지 */
  let aiming = false;
  let failures = 0;
  /** 물어볼 요청을 찾지 못해 라우터에 바로 맡겼는지. 맡긴 뒤에도 찾지 못하면 응답을 읽지 못하는 것이다. */
  let blind = false;
  /** 확인하는 동안 주소가 바뀌거나 사용자가 링크를 눌렀는지 알아보는 번호 */
  let turn = 0;
  let indicator = null;
  /** 페이지의 라우터가 링크를 처리하지 않은 주소. 여기서는 다시 해 보지 않는다. */
  let unsupported = null;

  const here = () => location.pathname + location.search;

  /** 화면의 글 목록(공지 제외): [{ el: 행, link, id }] */
  function readRows() {
    const out = [];
    for (const el of document.querySelectorAll(selectors.list.row)) {
      const link = el.matches('a') ? el : el.querySelector(':scope > a[href*="/s/"]');
      const id = link?.pathname.split('/')[3];
      if (id) out.push({ el, link, id });
    }
    return out;
  }

  /** 게시판이나 검색 결과의 첫 페이지인지. 글 아래의 목록에서는 읽던 글까지 다시 받게 되므로 돌지 않는다. */
  function isFirstPage() {
    const p = new URLSearchParams(location.search).get('p');
    return /^\/s\/[^/]+\/?$/.test(location.pathname) && (p === null || p === '1') && !location.hash;
  }

  function clearLine() {
    lineFade?.cancel();
    lineFade = null;
    for (const el of document.querySelectorAll(`[${LINE_ATTR}]`)) el.removeAttribute(LINE_ATTR);
  }

  function drawLine(el, side) {
    clearLine();
    el.setAttribute(LINE_ATTR, side);
    const faded = getComputedStyle(el).boxShadow.replace(/rgb\(.*?\)/, 'transparent'); // 'none'으로 바꾸면 선이 움직이며 사라진다
    lineFade = el.animate({ boxShadow: faded }, { delay: LINE_MS, duration: LINE_FADE_MS, fill: 'forwards' });
    lineFade.onfinish = clearLine;
    holdLine();
  }

  /** 보지 못한 사이에 경계선이 사라지지 않게, 다른 탭을 보는 동안은 멈춘다. */
  function holdLine() {
    if (document.hidden) lineFade?.pause();
    else lineFade?.play();
  }

  /** 경계선에 가까운 글부터 차례로 펼친다. 페이지의 속성을 바꾸지 않게 Web Animations로만 움직인다. */
  function unfold(rows) {
    if (root.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const heights = rows.map(({ el }) => el.getBoundingClientRect().height);
    const step = Math.min(UNFOLD_STEP_MS, UNFOLD_SPREAD_MS / rows.length);
    rows.forEach(({ el }, i) => {
      el.animate(
        [
          { height: '0px', minHeight: '0px', overflow: 'clip', opacity: 0, transform: 'translateY(-8px)' },
          { height: `${heights[i]}px`, minHeight: '0px', overflow: 'clip', opacity: 1, transform: 'none' },
        ],
        { duration: UNFOLD_MS, delay: (rows.length - 1 - i) * step, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)', fill: 'backwards' },
      );
    });
  }

  /** 흔적 없이 숨긴 글은 세지 않는다. */
  const isShown = ({ link }) => link.checkVisibility();

  function reveal(fresh, rest) {
    const shown = fresh.filter(isShown);
    if (shown.length === 0) return;
    const old = rest.find(isShown);
    if (old) drawLine(old.el, 'above');
    else drawLine(shown.at(-1).el, 'below');
    unfold(shown);
  }

  /**
   * 행이 바뀌었을 때 화면의 목록을 다시 읽는다. 맨 위에 이어진 처음 보는 글이 새 글이다.
   * 글이 지워져 아래에 다음 페이지의 글이 올라온 것은 새 글이 아니다.
   */
  function readList() {
    const rows = readRows();
    if (rows.length === 0) return;
    const known = page === here() ? seen : null;
    if (!known) {
      page = here();
      seen = new Set();
      clearLine();
    }
    const old = known ? rows.findIndex(({ id }) => known.has(id)) : 0;
    const count = old < 0 ? rows.length : old;
    for (const { id } of rows) seen.add(id);
    if (count === 0 || !options.autoRefresh || !isFirstPage()) return;
    rescan(); // 차단한 글을 먼저 가려야 펼칠 글과 높이를 안다
    reveal(rows.slice(0, count), rows.slice(count));
  }

  function onListData(e) {
    if (typeof e.detail !== 'string') return;
    const [key, body] = e.detail.split(' ');
    const bytes = articleList.fromBase64(body);
    learnTimes(bytes);
    if (key === '0') return; // HTML에 들어 있던 응답은 다시 보낼 요청이 없다
    requests.set(key, articleList.articleIds(bytes)?.join() ?? '');
    if (requests.size > MAX_REQUESTS) requests.delete(requests.keys().next().value);
  }

  /** 응답에서 글을 올린 시각을 읽어 두고, 기다리던 확인을 그에 맞춘다. */
  function learnTimes(bytes) {
    for (const [id, time] of articleList.postedTimes(bytes)) {
      posted.delete(id); // 다시 넣어 오래된 것부터 지워지게 한다
      posted.set(id, time);
    }
    while (posted.size > MAX_POSTED) posted.delete(posted.keys().next().value);
    retune();
  }

  /** 자동 주기가 달라졌을 수 있을 때 기다리던 확인을 다시 예약한다. 찾아 둔 새 글을 펼치려고 마우스를 기다리는 중이면 두고 본다. */
  function retune() {
    if (timer && !aiming && options.refreshSeconds === settings.REFRESH_AUTO) arm();
  }

  /** 확인 주기(ms). 다른 목록을 미리 받은 응답도 섞여 있으므로 화면에 있는 글의 시각만 본다. */
  function period() {
    if (options.refreshSeconds !== settings.REFRESH_AUTO) return options.refreshSeconds * SECOND_MS;
    const times = readRows().map(({ id }) => posted.get(id)).filter((time) => time !== undefined);
    return (articleList.checkSeconds(times, Date.now()) ?? DEFAULT_SECONDS) * SECOND_MS;
  }

  /** 화면의 목록을 받아 온 요청의 번호. 링크에 마우스를 올리기만 해도 다른 목록을 미리 받으므로 글 ID로 확인한다. */
  function requestOf(rows) {
    if (rows.length === 0) return null; // 오류 화면을 빈 목록의 응답과 같다고 보지 않는다
    const ids = rows.map(({ id }) => id).join();
    for (const [key, value] of [...requests].reverse()) if (value === ids) return key;
    return null;
  }

  /** 그 요청을 다시 보내 지금의 글 ID들을 받는다. 받지 못하거나 읽을 수 없으면 null. 그만둔 확인의 늦은 답과 섞이지 않게 확인 번호(turn)를 붙인다. */
  function ask(key) {
    const question = `${key}.${turn}`;
    return new Promise((resolve) => {
      document.addEventListener('b64d-list-answer', function onAnswer(e) {
        const [answered, body] = String(e.detail).split(' ');
        if (answered !== question) return;
        document.removeEventListener('b64d-list-answer', onAnswer);
        const bytes = articleList.fromBase64(body ?? '');
        learnTimes(bytes);
        resolve(articleList.articleIds(bytes));
      });
      document.dispatchEvent(new CustomEvent('b64d-list-ask', { detail: question }));
    });
  }

  /** 페이지의 라우터가 데이터를 다시 받게 한다. 스크롤 위치와 방문 기록은 그대로다. */
  function refreshPage() {
    const link = document.createElement('a');
    link.href = here();
    link.dataset.sveltekitReset = 'false';
    link.hidden = true;
    document.body.append(link);
    root.addEventListener('click', (e) => {
      if (e.target !== link || e.defaultPrevented) return;
      e.preventDefault(); // 라우터가 받지 않았다. 그대로 두면 페이지 전체가 새로 열린다
      unsupported = here();
    }, { once: true });
    link.click();
    link.remove();
  }

  /**
   * 누르려던 글이 새 글에 밀려 다른 글을 누르지 않게 기다릴 시간(ms).
   * 맨 위의 글이 화면 위로 지나갔으면 브라우저가 보던 자리를 지키므로(스크롤 앵커링) 기다리지 않는다.
   */
  function aimTime() {
    const first = readRows().find(isShown);
    if (!first || first.el.getBoundingClientRect().bottom <= 0) return 0;
    return Math.max(0, lastAim + AIM_MS - Date.now());
  }

  function onPointer(e) {
    lastAim = e.target instanceof Element && e.target.closest(selectors.list.root) ? Date.now() : 0;
  }

  /** 새 글이 없어도 목록을 다시 받을 때인지. 새 글만 보면 댓글 수와 지워진 글이 옛날 그대로 남는다. */
  function isStale() {
    return options.refreshMaxSkip > 0 && Date.now() - lastRefresh >= options.refreshMaxSkip * SECOND_MS;
  }

  async function check() {
    timer = 0;
    aiming = false;
    if (aimTime() > 0) return waitForAim();
    lastTry = Date.now();
    // 주소만 바뀌고 행은 그대로였던 화면. 주소가 바뀐 직후에는 앞 화면의 행이 남아 있을 수 있어 여기서 읽는다.
    if (page !== here()) readList();
    if (document.querySelector(BUSY)) return arm();
    if (!navigator.onLine) { // 라우터에 맡기면 목록이 오류 화면으로 바뀐다
      setFailures(failures + 1);
      return arm();
    }
    const rows = readRows();
    const key = requestOf(rows);
    if (key) {
      const mine = ++turn;
      const ids = await ask(key);
      if (mine !== turn) return undefined; // 그사이에 멈췄거나 다시 예약했다
      lastTry = Date.now(); // 답이 주기보다 늦게 와도 쉬지 않고 다시 묻지 않게 한다
      blind = false;
      setFailures(ids ? 0 : failures + 1);
      if (!ids || ids.length === 0 || document.querySelector(BUSY)) return arm();
      if (seen.has(ids[0]) && !isStale()) return arm();
    } else {
      // 목록이 사라졌으면(오류 화면) 다시 받아 되돌린다
      const hasRows = rows.length > 0;
      setFailures(hasRows && !blind ? 0 : failures + 1);
      blind = hasRows;
    }
    if (aimTime() > 0) return waitForAim(); // 묻는 사이에 움직이기 시작했다
    lastRefresh = lastTry; // 다음 확인의 때를 재는 시각과 같아야, 주기와 같은 시간을 골랐을 때 한 번 더 미뤄지지 않는다
    refreshPage();
    update();
    return arm();
  }

  function arm() {
    clearTimeout(timer);
    timer = 0;
    aiming = false;
    if (running === null) return;
    const wait = Math.min(period() * 2 ** failures, MAX_INTERVAL_MS);
    schedule(Math.max(0, lastTry + wait - Date.now()));
  }

  /** 목록 위에서 움직이는 마우스가 멈출 때까지 기다린다. */
  function waitForAim() {
    aiming = true;
    schedule(aimTime());
  }

  function schedule(ms) {
    clearTimeout(timer);
    timer = setTimeout(check, ms);
  }

  function setFailures(n) {
    failures = n;
    indicator?.classList.toggle('is-failing', n > 0);
  }

  function showIndicator() {
    const show = running !== null && options.refreshIndicator;
    if (show && !indicator) {
      indicator = document.createElement('div');
      indicator.className = 'b64d-refresh';
      indicator.setAttribute('aria-hidden', 'true');
      indicator.append(replacer.icon('refresh'));
      document.body.append(indicator);
      setFailures(failures);
    } else if (!show && indicator) {
      indicator.remove();
      indicator = null;
    }
  }

  /** 지금 화면에서 돌아야 하는지 보고 시작하거나 멈춘다. */
  function update() {
    const at = here();
    // 목록이 있었는데 사라진 주소는 오류 화면이므로 계속 돈다
    const hasList = page === at || document.querySelector(selectors.list.row) !== null;
    const next = options.autoRefresh && !document.hidden && at !== unsupported && isFirstPage() && hasList ? at : null;
    if (next === running) return;
    if (next !== lastPage && !document.hidden) clearLine();
    // 다른 탭에 다녀온 것이면 남은 시간만 기다린다. 오래 있다 왔으면 바로 확인한다.
    if (next !== null && next !== lastPage) {
      lastTry = Date.now();
      lastRefresh = lastTry;
      blind = false;
      setFailures(0);
    }
    if (next !== null) lastPage = next;
    else if (!document.hidden) {
      // 다른 화면으로 갔으면 잊는다. 돌아왔을 때 바로 확인하면 아직 남아 있는 앞 화면의 행을 읽는다.
      lastPage = null;
      page = null;
    }
    running = next;
    turn++;
    arm();
    showIndicator();
  }

  /** 사용자가 다른 화면으로 가는 중에 새로고침하면 그 이동이 취소된다. 주기를 처음부터 다시 센다. */
  function postpone() {
    if (running === null) return;
    turn++;
    lastTry = Date.now();
    arm();
  }

  function onMutations(records) {
    const isRow = (n) => n.nodeType === Node.ELEMENT_NODE && (n.matches(selectors.list.row) || n.querySelector(selectors.list.row));
    if (records.some((r) => [...r.addedNodes].some(isRow))) {
      readList();
      if (failures > 0 && !blind) { // 오류 화면에서 되돌아왔다. 늘어난 간격을 기다리지 않는다
        setFailures(0);
        lastTry = Date.now();
        if (timer) arm();
      }
      retune(); // 응답은 행보다 먼저 오므로, 새 행의 시각은 여기서 반영한다
    }
    update();
  }

  function setOptions(next) {
    const changed = options.refreshSeconds !== next.refreshSeconds;
    options = next;
    if (!rescan) return;
    if (!options.autoRefresh) clearLine();
    update();
    if (changed && timer) arm(); // 확인하는 중이면(timer가 0) 끝난 뒤에 새 주기로 예약한다
    showIndicator();
  }

  /** listAuthors.start보다 먼저 부른다. 그때까지 모인 목록 응답이 한꺼번에 오기 때문이다. */
  function start(scan) {
    rescan = scan;
    document.addEventListener('b64d-list-data', onListData);
    readList();
    update();
    new MutationObserver(onMutations).observe(document.body, { childList: true, subtree: true });
    document.addEventListener('visibilitychange', () => {
      holdLine();
      update();
    });
    root.navigation?.addEventListener('currententrychange', update); // 화면은 그대로이고 주소만 바뀔 때
    root.addEventListener('online', () => {
      setFailures(0);
      arm();
    });
    document.addEventListener('pointermove', onPointer, { capture: true, passive: true });
    document.addEventListener('pointerdown', onPointer, { capture: true, passive: true });
    root.addEventListener('popstate', postpone);
    root.addEventListener('submit', postpone, true);
    root.addEventListener('click', (e) => {
      if (e.isTrusted && e.target instanceof Element && e.target.closest('a[href]')) postpone();
    }, true);
  }

  root.B64D = Object.assign(root.B64D || {}, { autoRefresh: { start, setOptions } });
})(globalThis);
