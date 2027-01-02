// 서비스 워커: 콘텐츠 스크립트가 물어본 다운로드 링크를 그 사이트에 확인한다.
// 페이지 쪽 스크립트는 호스트 권한이 있는 사이트(kio.ac 등)의 응답도 읽을 수 없어서 여기서 요청한다.
// 확장이 갱신된 것을 알아채고, 바뀐 점을 코네 탭 하나에만 넘기는 일도 한다.
// 코네의 이미지를 우클릭했을 때의 이미지 검색 메뉴도 여기서 만든다.
'use strict';

importScripts('lib/browser-api.js', 'lib/settings.js', 'lib/link-check.js', 'lib/release-notes.js', 'lib/image-search.js');

(function (root) {
  const { api, settings, linkCheck, releaseNotes, imageSearch } = root.B64D;

  /** 결과를 다시 쓰는 시간. 만료된 링크는 되살아나는 일이 드물어 길게 둔다. */
  const KEEP_MS = { alive: 10 * 60_000, dead: 6 * 60 * 60_000, unknown: 60_000 };
  const MAX_PARALLEL = 4;

  /** 확인 중인 링크 → 결과 Promise. 같은 링크를 동시에 두 번 묻지 않는다. */
  const pending = new Map();
  const waiting = [];
  let running = 0;

  async function withSlot(fn) {
    if (running >= MAX_PARALLEL) await new Promise((resolve) => waiting.push(resolve));
    else running++;
    try {
      return await fn();
    } finally {
      const next = waiting.shift();
      if (next) next(); // 자리를 그대로 넘긴다
      else running--;
    }
  }

  /** 자동 디코딩이나 링크 만료 표시를 껐거나, 사용자가 브라우저 설정에서 그 사이트의 접근을 막았으면 묻지 않는다. */
  async function isOn(target) {
    const origin = linkCheck.originOf(target);
    const [s, allowed] = await Promise.all([settings.load(), origin ? api.hasOrigins([origin]) : true]);
    return s.enabled && s.linkStatus && allowed;
  }

  async function lookUp(target, key, remember) {
    const saved = (await api.sessionGet(key))[key];
    if (saved && Date.now() - saved.at < KEEP_MS[saved.state]) return saved.state;
    return withSlot(async () => {
      if (!(await isOn(target))) return 'unknown'; // 차례를 기다리는 동안 껐으면 묻지 않는다
      const state = await linkCheck.check(target);
      // 저장하지 못해도 확인한 결과는 쓴다
      if (remember) await api.sessionSet({ [key]: { state, at: Date.now() } }).catch(() => {});
      return state;
    });
  }

  /** remember: 결과를 기억할지. 시크릿 창에서 본 링크는 창을 닫은 뒤에 남지 않게 기억하지 않는다. */
  async function stateOf(href, remember) {
    const target = linkCheck.parse(href);
    if (!target || !(await isOn(target))) return 'unknown';
    const key = `link:${target.site}:${target.kind}:${target.id}`;
    const job = `${key}:${remember}`;
    if (!pending.has(job)) pending.set(job, lookUp(target, key, remember).finally(() => pending.delete(job)));
    return pending.get(job);
  }

  // notesFrom: 아직 알리지 않은 갱신의 이전 버전. 알리고 나면 지운다.

  /** 앞의 갱신을 알리기 전에 또 갱신되면 처음의 버전을 남겨, 그사이에 바뀐 점을 모두 알린다. */
  async function rememberUpdate(previousVersion) {
    if (releaseNotes.compare(previousVersion, api.version()) >= 0) return; // 개발 중에 다시 불러왔거나 버전을 내렸다
    const { notesFrom } = await api.localGet('notesFrom');
    if (!notesFrom) await api.localSet({ notesFrom: previousVersion });
  }

  async function takeNotes() {
    const { notesFrom } = await api.localGet('notesFrom');
    if (!notesFrom) return [];
    const { updateNotes } = await settings.load();
    await api.localRemove('notesFrom');
    return releaseNotes.toShow(updateNotes, notesFrom, api.version());
  }

  /** 여러 탭이 함께 물어도 한 탭만 받게 차례로 답한다. */
  let taking = Promise.resolve();
  function takeNotesOnce() {
    const taken = taking.then(takeNotes);
    taking = taken.catch(() => {});
    return taken;
  }

  /** 설정을 빠르게 껐다 켜도 지우고 만드는 일이 섞이지 않게 차례로 한다. */
  let menuReady = Promise.resolve();
  function updateMenu() {
    menuReady = menuReady.then(async () => {
      const { imageSearch: on } = await settings.load();
      await api.setMenu(on ? imageSearch.menuItems() : []);
    }).catch(() => {});
  }

  async function searchImage(menuItemId, src, tab) {
    if (!imageSearch.searchUrl(menuItemId, src)) return;
    // 새 주소를 받지 못하면 원래 주소로라도 연다
    const fresh = imageSearch.isExpired(src) ? await api.askTab(tab, { type: 'fresh-image', src }).catch(() => null) : null;
    await api.openBeside(imageSearch.searchUrl(menuItemId, fresh ?? src), tab);
  }

  api.onReady(updateMenu);
  settings.onChange(updateMenu);
  api.onMenuClick(searchImage);
  api.onUpdated(rememberUpdate);
  api.onMessage((message, sender) => {
    if (message?.type === 'link-state') return stateOf(String(message.url), !sender.tab?.incognito);
    if (message?.type === 'take-notes') return takeNotesOnce();
    return undefined;
  });
})(globalThis);
